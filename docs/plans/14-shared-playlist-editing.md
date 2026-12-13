# 14 — Collaborative curated playlists (shared playlists are editable, dismissible per viewer)

Issue: #14. Type: `feat`. Branch: `feat/14-shared-playlist-editing` from `dev`.
Related: #27 (asset lifecycle), #28 (save from a shared playlist), #30 (playlist edge cases).

> "When a playlist is shared with someone, they should be able to add songs or modify the
> playlist."
>
> Product owner, this session: everyone a playlist is shared with can add and remove songs
> and edit its attributes; only the owner can delete it. When a member deletes a shared
> playlist it disappears for them and stays for everyone else.

## Why this is not a small change

Playlists are already rows: `user_playlists`, `user_playlist_tracks`, `user_playlist_shares`
(`db/templates/00000000000001_init.sql.template:248`, `:267`, `00000000000002_...:23`).
Three things block collaboration:

1. **Items point at the owner's library, not at a song.** `user_playlist_tracks.user_track_id`
   references `user_tracks` with `on delete cascade`, and every read proves the ownership:
   `_track_count_sql` (`services/user_playlists.py:108`) and `list_track_ids` +
   `tracks.list_tracks_by_ids` (`:255`, `:273`) join `ut.user_id = p.user_id`. A member
   therefore has no row of their own to add, and anything they inserted would be filtered out.
   Pointing items at whoever added them is worse: the cascade deletes the item for
   *everyone* when that person removes the song from their own library, which is precisely
   the behaviour the product owner ruled out.
2. **Every mutation is owner-scoped.** `_lock_playlist` (`:474`) requires `p.user_id = $2`
   for add, remove, reorder, rename and cover.
3. **"Delete" must mean two different things.** `delete_user_playlist` (`:238`) sets
   `user_playlists.deleted_at`, which removes the playlist for everybody. A member needs a
   per-`(playlist, viewer)` dismissal instead.

## Decisions taken

- **Playlist items reference an asset, the playlist owns its own metadata.** An item becomes
  "this song, added by this member, at this position". The playlist stops being a view over
  someone's library and becomes a document in its own right. This is what makes a song
  survive its adder leaving, and it is recorded in `docs/adr/0001-playlist-items-reference-assets.md`.
- **Membership equals edit rights.** Everyone a playlist is shared with can add, remove and
  reorder songs and edit name/description/cover. Only the owner can delete the playlist and
  manage the share list. No `role` column: a binary model today, a one-line migration if
  read-only guests are ever wanted.
- **Two kinds of removal.** Owner: `user_playlists.deleted_at` (gone for everyone).
  Member: `user_playlist_shares.dismissed_at` (gone for that viewer only). Re-sharing clears it.
- **A member adds songs from their own library only.** `POST /{playlist_id}/tracks` keeps
  taking the caller's `track_id`, and the server resolves it to an asset through the
  *caller's* library, so per-viewer visibility stays honest. Adding by URL or from another
  playlist's items is out of scope.
- **Per-song metadata (title/artist/album renames) stays a library feature.** Members edit
  the playlist's attributes, not each item's tags; the item carries a snapshot of the
  owner's current values so a shared playlist renders exactly as it does today.

## Changes

### 1. Migration `db/templates/00000000000004_collaborative_playlists.sql.template`

Edit the template, then run `python3 scripts/render_migrations.py` and commit the rendered
`db/migrations/00000000000004_*.sql`. Never hand-edit `db/migrations/`.

- `user_playlist_tracks`
  - `add column id uuid primary key default gen_random_uuid()` — items need a stable
    identity for the UI key, the player queue and `DELETE .../tracks/{item_id}`; today the
    identity is the `(playlist_id, user_track_id)` pair.
  - `add column asset_id uuid references {{schema}}.media_assets (id) on delete cascade` —
    an item whose asset was purged is not playable, so it goes with it (see the #27 note).
  - `add column added_by uuid references {{schema}}.profiles (id) on delete set null`.
  - `add column custom_title/custom_artist/custom_album text not null default ''` — the
    display snapshot, backfilled from the owner's `user_tracks`.
  - **Backfill**: `update user_playlist_tracks t set asset_id = ut.asset_id, added_by =
    (select p.user_id from user_playlists p where p.id = t.playlist_id), custom_* = ut.custom_*
    from user_tracks ut where ut.id = t.user_track_id`.
  - Replace the primary key with `(playlist_id, asset_id)`; keep
    `user_playlist_tracks_position_key` (deferrable) and the `t.position` ordering index.
  - `user_track_id` becomes **nullable and stays**: the new code never reads it, the
    backfill keeps it populated for owner-added items, and old code still works, which is
    the entire rollback story. Dropping it is a documented follow-up once this ships.
- `user_playlist_shares`
  - `add column dismissed_at timestamptz`, plus
    `create index user_playlist_shares_live_idx on (user_id, created_at desc) where dismissed_at is null`.
- The migration must be idempotent (`add column if not exists`, `create index if not exists`)
  and must render cleanly under `DB_SCHEMA=public` and a custom schema.

### 2. `backend/app/services/user_playlists.py`

- New `resolve_access(db, playlist_id, viewer) -> tuple[dict, str] | None` returning
  `"owner"` or `"member"`, replacing the inline owner check in
  `get_accessible_playlist_with_tracks` (`:331`) and `list_shared_with_user` (`:287`).
- `_lock_playlist` (`:474`) takes the access level: `select ... for update` on the playlist
  row, allowed when `p.user_id = $viewer` **or** a live `user_playlist_shares` row exists.
  Keep the lock: it is what serializes concurrent position assignment for two editors.
- `add_track`: authorize as owner **or** member; resolve `track_id` against the caller's
  own visible library (`ut.user_id = $caller`); insert `(playlist_id, asset_id, added_by,
  custom_*, position)` with `on conflict (playlist_id, asset_id) do nothing`; bump
  `updated_at`.
- `remove_track` / `reorder_tracks`: authorize as owner or member, operate on item ids.
- `update_user_playlist` (name/description) and `set_cover`/`delete_cover`: owner or member.
- `delete_user_playlist` stays **owner only**; add `dismiss_shared_playlist` writing
  `dismissed_at` on the member's share row (idempotent).
- New `list_playlist_items(db, playlist_id, viewer)`: project the `Track` shape the
  frontend already consumes (`id` = item id, `asset_id`, `title`, `artist`, `album`,
  `duration_seconds`, `thumbnail_url`, plus the fields `TrackOut` needs) from
  `user_playlist_tracks` + `media_assets` + the item's `custom_*` snapshot. Visibility is
  `a.status = 'ready'` — no per-user library or job condition any more, which is the whole
  point.
- `_track_count_sql` (`:108`): count items of the playlist with a ready asset.
- `list_shared_with_user` (`:287`): exclude `dismissed_at is not null` and keep
  `is_owner = false`.

### 3. `backend/app/api/routes/user_playlists.py`

- `GET /{playlist_id}` — unchanged shape; `is_owner` now distinguishes owner from member,
  and both get a full detail.
- `DELETE /{playlist_id}` (`:333`) — owner soft-deletes, member dismisses, `204` either way,
  `404` when the caller has neither.
- `POST /{playlist_id}/tracks` (`:355`) — accepts a member; the payload keeps `track_id`.
- `DELETE /{playlist_id}/tracks/{item_id}` (`:423`) and `PUT .../tracks/order` (`:389`) —
  item ids instead of user-track ids.
- `PATCH /{playlist_id}` (`:308`), `POST|DELETE /{playlist_id}/cover` (`:534`, `:575`) —
  owner or member.
- Share endpoints (`:454`, `:477`, `:506`) — owner only, unchanged.

### 4. Frontend

- `frontend/src/pages/UserPlaylistDetail.tsx` — the `isOwner` flag stops gating editing
  (`:355` menu, `:387` add-tracks, `:412` `readOnly`, `:431`/`:444`/`:453`/`:461`/`:470`
  dialogs, `:299` `is_owner ?? true`):
  - members keep Add tracks, row move/remove and the Edit details dialog;
  - the options menu for a member offers only "Remove from my playlists" (the delete
    confirmation wording becomes "this only removes it from your playlists");
  - Share and per-row track editing stay owner-only, with a short comment saying why.
- `frontend/src/components/AddToPlaylistDialog.tsx` — list owned **and** shared playlists
  (`listUserPlaylists` + the `/shared` endpoint) so a track can be added to a shared one.
- `frontend/src/lib/api.ts` — item-id based remove/reorder calls.
- `frontend/src/i18n/` — the new member-facing strings in every locale the repo ships.
- Keep the tab order and focus handling of the existing dialogs; no new component.

### 5. CI

`.github/workflows/ci.yml`, `postgres` job: add `asset_id` / `dismissed_at` to the
"Assert the local-auth columns exist"-style check (that step is the cheapest place to catch
a migration that silently did not add a column).

## Test-first order for the Builder

1. **Integration tests first** (they need `TEST_DATABASE_URL`, which CI's `postgres` job and
   a local container provide):
   - the backfill maps every existing item to its asset and keeps the position order;
   - a member's `add_track` inserts with the caller as `added_by` and the caller's asset;
   - two concurrent adds get distinct positions (the row lock holds);
   - owner delete hides the playlist for everyone; member dismiss hides it for that member
     only and the owner still sees it;
   - re-sharing a dismissed playlist brings it back;
   - an item added by a member survives that member deleting the song from their own library
     (the cascade that motivated this plan no longer applies).
2. **Unit/API tests against the fakes** (`backend/tests/v2/`): access resolution
   (owner/member/stranger), member 404s on share management, member 204 on dismiss,
   owner 204 on delete, `GET` detail for a member carries `is_owner: false` and the items.
3. **Frontend**: extend `UserPlaylistDetail` behaviour tests only if a test seam already
   exists (the player's vitest setup from #11 covers pure modules); otherwise verify by
   `npm run build` and the manual check.
4. **Mutation checks** — break it, watch the named test fail, revert:
   - drop the `dismissed_at is null` filter → the re-share test must fail;
   - make `_lock_playlist` owner-only again → the member add test must fail;
   - drop the `asset_id` backfill → the backfill test must fail;
   - make `delete_user_playlist` set `deleted_at` for a member too → the "owner still sees
     it" test must fail.
5. **Full pass**: `python3 -m pytest backend/tests -q` with and without
   `TEST_DATABASE_URL`, `ruff check backend`, `cd frontend && npm test && npm run build`,
   `DB_SCHEMA=public python3 scripts/render_migrations.py --check`, `./scripts/check_v2.sh`.

## Out of scope

- **Reference counting for playlist items** (issue #27). Once items reference assets
  directly, an asset that only a playlist holds must not be purged; the #27 plan must count
  `user_playlist_tracks.asset_id` as a live reference. This PR only makes that possible, and
  the ADR records it.
- Saving a shared playlist's song into the caller's own library (issue #28).
- Adding a song by URL, or from another playlist's items.
- Per-item metadata editing by members.
- Real-time collaboration (websockets, live cursors). Concurrent edits resolve through the
  playlist row lock plus a fresh fetch after each mutation.

## Risks

| Risk | Mitigation |
| --- | --- |
| Migration rewrite of `user_playlist_tracks` | one migration, idempotent, backfilled in place; `user_track_id` stays populated so the old code path still works and a revert is safe |
| Two editors, lost position updates | playlist row `FOR UPDATE` lock; deferrable unique position index; the client refetches after each mutation |
| A member sees a song their library cannot resolve | items are asset-based and only need `media_assets.status = 'ready'`; the media token needs nothing else |
| An asset purged from under a playlist | item `on delete cascade`, and #27 must count playlist references before deleting anything |
| Authorization drift between routes | one `resolve_access` helper, used by every service call; the API tests assert member/stranger behaviour per endpoint |
| Shared playlists leaking into the owned list | `list_user_playlists` stays owner-scoped; members only see theirs through `/shared` |

## Rollback

Revert the squash commit. The migration is additive apart from the primary-key swap:
`asset_id`, `added_by`, `custom_*`, `id` and `dismissed_at` are new and `user_track_id`
remains populated, so the previous code reads the old columns and ignores the new ones. If
the schema itself must go, the down-migration is: restore the `(playlist_id, user_track_id)`
primary key, drop the added columns and indexes. No user data is destroyed either way
(deletion stays soft in both directions).

## Manual check

Two accounts (owner and a second approved account). Share a playlist from the owner, then as
the member: add a song from your own library, remove one, reorder, rename the playlist and
change its cover; confirm the owner sees all of it after a refresh. As the member, delete the
playlist: it disappears from "shared" and the owner still has it, with the member's songs
intact. Re-share from the owner and it reappears for the member.

## Proof (paste the real output in the PR)

```
python3 -m pytest backend/tests -q
TEST_DATABASE_URL=postgresql://... python3 -m pytest backend/tests -q
ruff check backend
cd frontend && npm test && npm run build
DB_SCHEMA=public python3 scripts/render_migrations.py --check
./scripts/check_v2.sh
```

Plus the four mutation checks, each with the failing test name and the restored passing run.
