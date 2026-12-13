# 0001 — A curated playlist owns asset references, not rows of one user's library

Status: proposed (issue #14). Date: 2026-12-13.

## Context

`user_playlist_tracks.user_track_id` points at `user_tracks`, which is a *per-user* library
row: `unique (user_id, asset_id)` with the user's own `custom_title`/`custom_artist`/
`custom_album` and their own `deleted_at`. Every read of a curated playlist joins the
owner's `user_tracks` (`services/user_playlists.py:108`, `:255`) and requires the owner's
own ready, non-hidden download job for the song to be listed at all.

Sharing (`user_playlist_shares`) was therefore built as read-through: the viewer sees the
owner's library through the playlist, and all writes stay owner-scoped
(`_lock_playlist`, `services/user_playlists.py:474`).

Issue #14 asks for collaborative editing: everyone a playlist is shared with can add,
remove and reorder songs and edit the playlist's attributes, while only the owner can
delete it.

## Decision

A curated playlist item references the **asset** (`media_assets.id`) and carries its own
snapshot of the display metadata and the member who added it. It no longer references a
`user_tracks` row of any user.

The personal library keeps `user_tracks`; a playlist is an independent document of asset
references.

## Consequences

- A song added by a member survives that member deleting it from their own library. With
  `user_track_id`, `on delete cascade` would have removed the item for *everyone*.
- Read authorization becomes "ready asset", not "a specific user's visible library", which
  is what lets a member play a song they never downloaded.
- **The asset lifecycle must learn about this reference.** An asset that only playlists
  reference is still in use; issue #27 must count `user_playlist_tracks.asset_id` before
  purging, or a collaborative playlist loses its files when the last member's library drops
  the song. This ADR is why #27 cannot be specified purely in terms of `user_tracks`.
- Item rows need their own identity (`id`) for reorder, remove and UI keys; primary key
  becomes `(playlist_id, asset_id)`.
- Deleting a playlist has two meanings: `user_playlists.deleted_at` for the owner (removes
  it for everyone) and `user_playlist_shares.dismissed_at` for a member (hides it for them
  only). Sharing again clears the dismissal.
- Per-song metadata editing (`PATCH /api/tracks/{id}`) stays a library feature; a playlist
  item shows the snapshot it was added with, so a shared playlist renders as the owner sees it.
- Rejected alternative: keep `user_track_id` and point it at the adder's library row. It
  requires either polluting the owner's library with rows they did not ask for, or letting
  one member's delete remove everyone's item, and it cannot represent a song nobody has.
