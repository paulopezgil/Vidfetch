-- Collaborative curated playlists.
--
-- A curated playlist stops being a window over its owner's library and becomes
-- a document of asset references: ``user_playlist_tracks.asset_id`` replaces the
-- ``user_track_id`` pointer, and each item carries the display metadata it was
-- added with plus the member who added it. That is what lets a member add a song
-- without owning a ``user_tracks`` row for it, and what stops one member's
-- library deletion from removing the song for everyone (see
-- docs/adr/0001-playlist-items-reference-assets.md).
--
-- ``user_track_id`` is kept, nullable and backfilled, so the previous code path
-- still reads a consistent database: a revert of the application code needs no
-- schema rollback. It is unused by the new code and is dropped in a follow-up.
--
-- ``user_playlist_shares.dismissed_at`` gives "delete" a second meaning: the owner
-- soft-deletes the playlist for everyone (``user_playlists.deleted_at``), a member
-- only hides it for themselves.
--
-- Order matters twice here: the old primary key is ``(playlist_id, user_track_id)``,
-- so ``user_track_id`` cannot be relaxed while that key exists, and ``asset_id``
-- must be backfilled and non-null before it can carry a key of its own.

-- ---------------------------------------------------------------------------
-- user_playlist_tracks: item identity, asset reference, adder, metadata snapshot
-- ---------------------------------------------------------------------------

alter table "public".user_playlist_tracks
    add column if not exists id uuid not null default gen_random_uuid();
alter table "public".user_playlist_tracks
    add column if not exists asset_id uuid;
alter table "public".user_playlist_tracks
    add column if not exists added_by uuid;
alter table "public".user_playlist_tracks
    add column if not exists custom_title text not null default '';
alter table "public".user_playlist_tracks
    add column if not exists custom_artist text not null default '';
alter table "public".user_playlist_tracks
    add column if not exists custom_album text not null default '';

-- Backfill from the owner's library row the item pointed at. ``added_by`` is the
-- playlist owner for every pre-existing item, because only the owner could add.
update "public".user_playlist_tracks t
set asset_id = ut.asset_id,
    custom_title = ut.custom_title,
    custom_artist = ut.custom_artist,
    custom_album = ut.custom_album,
    added_by = (
        select p.user_id
        from "public".user_playlists p
        where p.id = t.playlist_id
    )
from "public".user_tracks ut
where ut.id = t.user_track_id
  and t.asset_id is null;

-- Defensive: a row whose library pointer no longer resolves cannot be played and
-- would block the NOT NULL below. The foreign key makes this a no-op on a
-- consistent database.
delete from "public".user_playlist_tracks where asset_id is null;

alter table "public".user_playlist_tracks
    alter column asset_id set not null;

-- One asset may appear once per playlist. The old primary key made that hold
-- through ``user_tracks unique (user_id, asset_id)``; keep the invariant
-- explicitly before the unique constraint is added, lowest position wins.
delete from "public".user_playlist_tracks duplicate
using "public".user_playlist_tracks keeper
where duplicate.playlist_id = keeper.playlist_id
  and duplicate.asset_id = keeper.asset_id
  and (duplicate.position, duplicate.id) > (keeper.position, keeper.id);

-- ---------------------------------------------------------------------------
-- Swap the item key: ``(playlist_id, user_track_id)`` -> surrogate ``id``
--
-- Postgres has no ``add constraint if not exists``; each constraint is added
-- inside a guard so the migration can be re-run against a partly migrated schema.
-- ---------------------------------------------------------------------------

do $$
begin
    if exists (
        select 1 from pg_constraint
        where conname = 'user_playlist_tracks_pkey'
          and conrelid = '"public".user_playlist_tracks'::regclass
    ) then
        alter table "public".user_playlist_tracks
            drop constraint user_playlist_tracks_pkey;
    end if;
end
$$;

-- Items no longer need a library row to exist, only the asset.
alter table "public".user_playlist_tracks
    alter column user_track_id drop not null;

alter table "public".user_playlist_tracks
    add constraint user_playlist_tracks_pkey primary key (id);

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'user_playlist_tracks_playlist_asset_key'
          and conrelid = '"public".user_playlist_tracks'::regclass
    ) then
        alter table "public".user_playlist_tracks
            add constraint user_playlist_tracks_playlist_asset_key
            unique (playlist_id, asset_id);
    end if;
end
$$;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'user_playlist_tracks_asset_fkey'
          and conrelid = '"public".user_playlist_tracks'::regclass
    ) then
        -- A purged asset takes its playlist items with it: an item with no file
        -- is not playable. Anything that deletes assets must count playlist
        -- references first (issue #27).
        alter table "public".user_playlist_tracks
            add constraint user_playlist_tracks_asset_fkey
            foreign key (asset_id)
            references "public".media_assets (id)
            on delete cascade;
    end if;
end
$$;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'user_playlist_tracks_added_by_fkey'
          and conrelid = '"public".user_playlist_tracks'::regclass
    ) then
        alter table "public".user_playlist_tracks
            add constraint user_playlist_tracks_added_by_fkey
            foreign key (added_by)
            references "public".profiles (id)
            on delete set null;
    end if;
end
$$;

create index if not exists user_playlist_tracks_asset_idx
    on "public".user_playlist_tracks (asset_id);

-- ---------------------------------------------------------------------------
-- user_playlist_shares: per-viewer dismissal
-- ---------------------------------------------------------------------------

alter table "public".user_playlist_shares
    add column if not exists dismissed_at timestamptz;

-- "shared with me", hiding what the viewer dismissed.
create index if not exists user_playlist_shares_live_idx
    on "public".user_playlist_shares (user_id, created_at desc)
    where dismissed_at is null;
