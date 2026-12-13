"""Curated playlists over shared media assets.

A curated playlist belongs to one account and is shared with other approved
accounts. Its items reference the **asset** (``media_assets``) and carry their
own display metadata, so a playlist is no longer a window over any one user's
library: a song added by a member survives that member removing it from their
own library, and a member can add a song without the owner owning it. The
decision and its consequences are in ``docs/adr/0001-playlist-items-reference-assets.md``.

Every mutation goes through :func:`resolve_access` (read paths) or
:func:`_lock_playlist` (write paths), which return whether the caller owns the
playlist or was it shared with them. Content and attribute changes are open to
both; deleting the playlist and managing its share list stay owner-only.

"Delete" means two different things. The owner soft-deletes the playlist
(``user_playlists.deleted_at``) and it disappears for everybody. A member only
hides it for themselves (``user_playlist_shares.dismissed_at``) and the playlist
carries on for everyone else.

Positions are 0-based and compacted to ``0..n-1``. The database's unique
``(playlist_id, position)`` constraint is deferred, so a reorder can rewrite
every position inside one transaction without transient collisions, and the row
lock in :func:`_lock_playlist` serializes two members editing at once.
"""
from __future__ import annotations

import asyncio
from pathlib import Path, PurePosixPath
from typing import Any, Iterable, Literal, Mapping
from uuid import UUID

from ..core.db import Database
from . import tracks
from .storage import Storage, StorageError

MAX_PAGE_SIZE = 200
MAX_NAME_LENGTH = 200
MAX_DESCRIPTION_LENGTH = 500

# Who is asking: the account that owns the playlist, or one it is shared with.
Access = Literal["owner", "member"]


class UserPlaylistNotFoundError(ValueError):
    """The playlist is missing, soft-deleted, or not accessible to the caller."""


class UserPlaylistTrackNotFoundError(ValueError):
    """The track is not one of the caller's visible tracks."""


class InvalidTrackOrderError(ValueError):
    """The requested order is not an exact permutation of the membership."""


class ShareRecipientError(ValueError):
    """The email does not resolve to another approved account.

    The message is deliberately generic so the caller cannot use the share
    endpoint to discover which addresses are registered or pending approval.
    """


def _as_uuid(value: str | UUID) -> UUID:
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (AttributeError, TypeError, ValueError) as exc:
        raise ValueError("Invalid identifier.") from exc


def _clamp(limit: int, offset: int) -> tuple[int, int]:
    return max(1, min(MAX_PAGE_SIZE, int(limit))), max(0, int(offset))


def _clean_name(name: Any) -> str:
    if not isinstance(name, str):
        raise ValueError("Playlist name must be a string.")
    trimmed = name.strip()
    if not trimmed:
        raise ValueError("Playlist name is required.")
    if len(trimmed) > MAX_NAME_LENGTH:
        raise ValueError(
            "Playlist name must be at most "
            f"{MAX_NAME_LENGTH} characters."
        )
    return trimmed


def _clean_description(description: Any) -> str:
    if description is None:
        return ""
    if not isinstance(description, str):
        raise ValueError("Playlist description must be a string.")
    trimmed = description.strip()
    if len(trimmed) > MAX_DESCRIPTION_LENGTH:
        raise ValueError(
            "Playlist description must be at most "
            f"{MAX_DESCRIPTION_LENGTH} characters."
        )
    return trimmed


def _visible_track_predicate(schema_sql: str) -> str:
    """The ``GET /api/tracks`` visibility rule for a joined ``ut``/``a`` row.

    The caller must join ``user_tracks ut`` and ``media_assets a`` and supply
    the ownership condition; this fragment adds the deleted/ready/hidden part.
    Used to resolve a member's own library entry when they add a song.
    """
    return (
        "ut.deleted_at is null and a.status = 'ready' "
        f"and exists (select 1 from {schema_sql}.download_jobs j "
        "where j.user_id = ut.user_id and j.asset_id = ut.asset_id "
        "and j.status = 'ready' and j.library_hidden = false)"
    )


def _track_count_sql(schema_sql: str, alias: str = "p") -> str:
    """Count the playlist's items whose asset is still playable.

    Items are asset-backed now, so the count no longer depends on any user's
    library or download jobs: a member sees the same number the owner does.
    """
    return (
        f"(select count(*) from {schema_sql}.user_playlist_tracks t "
        f"join {schema_sql}.media_assets a on a.id = t.asset_id "
        f"where t.playlist_id = {alias}.id and a.status = 'ready') as track_count"
    )


def _playlist_columns(schema_sql: str, alias: str = "p") -> str:
    return (
        f"{alias}.id, {alias}.user_id, {alias}.name, {alias}.description, "
        f"{alias}.cover_path, {alias}.created_at, {alias}.updated_at, "
        f"{_track_count_sql(schema_sql, alias)}"
    )


# A playlist item projected into the same shape as a per-user ``TrackOut``.
# ``job_id`` is deliberately null: an item is playable without any download job
# belonging to the viewer (a member plays a song the owner downloaded), and the
# client only uses that field for library operations.
def _item_columns(schema_sql: str) -> str:
    return (
        "t.id, t.asset_id, null::uuid as job_id, a.canonical_id, "
        "coalesce(nullif(t.custom_title, ''), a.title, '') as title, "
        "t.custom_artist as artist, t.custom_album as album, "
        "null::text as cover_path, a.thumbnail_path, a.duration_seconds, "
        "a.file_size_bytes, a.output_ext, '' as format_selector, "
        "null::uuid as playlist_id, 'ready' as status, "
        "t.added_at as downloaded_at, t.added_at as updated_at"
    )


def _access_predicate(schema_sql: str, alias: str = "p") -> str:
    """Owner, or a member who has not dismissed the playlist.

    ``$1`` is the playlist id and ``$2`` the viewer for every query using this.
    """
    return (
        f"({alias}.user_id = $2 or exists ("
        f"select 1 from {schema_sql}.user_playlist_shares s "
        f"where s.playlist_id = {alias}.id and s.user_id = $2 "
        "and s.dismissed_at is null))"
    )


async def list_user_playlists(
    db: Database,
    user_id: str | UUID,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    """Return one page of the caller's live playlists, newest updated first."""
    owner = _as_uuid(user_id)
    limit, offset = _clamp(limit, offset)
    schema_sql = db.schema_sql

    total_row = await db.fetchrow(
        f"select count(*) as total from {schema_sql}.user_playlists p "
        f"where p.user_id = $1 and p.deleted_at is null",
        owner,
    )
    total = int(total_row["total"]) if total_row is not None else 0

    rows = await db.fetch(
        f"select {_playlist_columns(schema_sql)} "
        f"from {schema_sql}.user_playlists p "
        f"where p.user_id = $1 and p.deleted_at is null "
        f"order by p.updated_at desc, p.id desc limit $2 offset $3",
        owner,
        limit,
        offset,
    )
    return [dict(row) for row in rows], total


async def get_user_playlist(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> dict[str, Any] | None:
    """Return one live playlist owned by ``user_id``, or ``None``."""
    identifier = _as_uuid(playlist_id)
    owner = _as_uuid(user_id)
    record = await db.fetchrow(
        f"select {_playlist_columns(db.schema_sql)} "
        f"from {db.schema_sql}.user_playlists p "
        f"where p.id = $1 and p.user_id = $2 and p.deleted_at is null",
        identifier,
        owner,
    )
    return None if record is None else dict(record)


async def resolve_access(
    db: Database,
    playlist_id: str | UUID,
    viewer_id: str | UUID,
) -> tuple[dict[str, Any], Access] | None:
    """Return the playlist and how the viewer may act on it, or ``None``.

    ``None`` means missing, soft-deleted, or not shared with (or dismissed by)
    the caller, which every caller maps to the same 404 so a stranger cannot
    probe for playlist ids.
    """
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(viewer_id)
    schema_sql = db.schema_sql
    record = await db.fetchrow(
        f"select {_playlist_columns(schema_sql)}, "
        f"owner.email as owner_email, (p.user_id = $2) as is_owner "
        f"from {schema_sql}.user_playlists p "
        f"join {schema_sql}.profiles owner on owner.id = p.user_id "
        f"where p.id = $1 and p.deleted_at is null "
        f"and {_access_predicate(schema_sql)}",
        identifier,
        viewer,
    )
    if record is None:
        return None
    playlist = dict(record)
    playlist["is_owner"] = bool(playlist.get("is_owner"))
    playlist.setdefault("owner_email", "")
    return playlist, ("owner" if playlist["is_owner"] else "member")


async def create_user_playlist(
    db: Database,
    user_id: str | UUID,
    *,
    name: str,
    description: str | None = None,
) -> dict[str, Any]:
    """Create an empty playlist and return its ``UserPlaylistOut`` row."""
    owner = _as_uuid(user_id)
    cleaned_name = _clean_name(name)
    cleaned_description = _clean_description(description)
    record = await db.fetchrow(
        f"insert into {db.schema_sql}.user_playlists "
        f"(user_id, name, description) values ($1, $2, $3) "
        f"returning id, user_id, name, description, cover_path, "
        f"created_at, updated_at, 0 as track_count",
        owner,
        cleaned_name,
        cleaned_description,
    )
    if record is None:  # pragma: no cover - INSERT ... RETURNING always returns
        raise RuntimeError("Playlist insert returned no row.")
    return dict(record)


async def update_user_playlist(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
    fields: Mapping[str, Any],
) -> dict[str, Any] | None:
    """Update only the provided attributes of a playlist the caller can edit.

    The owner and every member may rename a playlist or change its description.
    Returns ``None`` when the playlist is missing, soft-deleted, or not
    accessible to the caller, which the router maps to a 404.
    """
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    schema_sql = db.schema_sql

    assignments = ["updated_at = now()"]
    args: list[Any] = [identifier, viewer]
    if "name" in fields:
        args.append(_clean_name(fields["name"]))
        assignments.append(f"name = ${len(args)}")
    if "description" in fields:
        args.append(_clean_description(fields["description"]))
        assignments.append(f"description = ${len(args)}")
    if len(args) == 2:
        raise ValueError("At least one playlist field is required.")

    record = await db.fetchrow(
        f"update {schema_sql}.user_playlists p "
        f"set {', '.join(assignments)} "
        f"where p.id = $1 and p.deleted_at is null "
        f"and {_access_predicate(schema_sql)} "
        f"returning {_playlist_columns(schema_sql)}",
        *args,
    )
    return None if record is None else dict(record)


async def delete_user_playlist(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> bool:
    """Soft-delete a playlist the caller owns; the rows are kept for audit.

    Owner only: a member removes the playlist from their own view with
    :func:`dismiss_shared_playlist` instead, and everybody else keeps it.
    """
    record = await db.fetchrow(
        f"update {db.schema_sql}.user_playlists "
        f"set deleted_at = now() "
        f"where id = $1 and user_id = $2 and deleted_at is null "
        f"returning id",
        _as_uuid(playlist_id),
        _as_uuid(user_id),
    )
    return record is not None


async def dismiss_shared_playlist(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> bool:
    """Hide a playlist shared with the caller, without affecting anyone else.

    Idempotent: dismissing twice keeps the first timestamp and still reports
    success. Returns ``False`` when nothing was shared with the caller.
    """
    record = await db.fetchrow(
        f"update {db.schema_sql}.user_playlist_shares "
        f"set dismissed_at = coalesce(dismissed_at, now()) "
        f"where playlist_id = $1 and user_id = $2 "
        f"returning user_id",
        _as_uuid(playlist_id),
        _as_uuid(user_id),
    )
    return record is not None


async def remove_playlist_for_viewer(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> bool:
    """Delete the playlist for its owner, or hide it for a member.

    Both paths look identical to the client (204). ``False`` means the caller
    neither owns nor was shared the playlist.
    """
    access = await resolve_access(db, playlist_id, user_id)
    if access is None:
        return False
    _, level = access
    if level == "owner":
        return await delete_user_playlist(db, playlist_id, user_id)
    return await dismiss_shared_playlist(db, playlist_id, user_id)


async def list_playlist_items(
    db: Database,
    playlist_id: str | UUID,
) -> list[dict[str, Any]]:
    """Return a playlist's playable items in position order.

    Not scoped by itself: call it only after the caller's access has been
    resolved. Items whose asset is not ready are omitted rather than shown as
    unplayable rows.
    """
    rows = await db.fetch(
        f"select {_item_columns(db.schema_sql)} "
        f"from {db.schema_sql}.user_playlist_tracks t "
        f"join {db.schema_sql}.media_assets a on a.id = t.asset_id "
        f"where t.playlist_id = $1 and a.status = 'ready' "
        f"order by t.position asc, t.id asc",
        _as_uuid(playlist_id),
    )
    return [dict(row) for row in rows]


async def list_item_ids(
    db: Database, playlist_id: str | UUID
) -> list[UUID]:
    """Return the playlist's item ids in position order."""
    rows = await db.fetch(
        f"select t.id from {db.schema_sql}.user_playlist_tracks t "
        f"where t.playlist_id = $1 order by t.position asc, t.id asc",
        _as_uuid(playlist_id),
    )
    return [row["id"] for row in rows]


async def get_accessible_playlist_with_tracks(
    db: Database,
    playlist_id: str | UUID,
    viewer_id: str | UUID,
) -> tuple[dict[str, Any], list[dict[str, Any]], bool] | None:
    """Return a playlist the viewer owns or that was shared with them.

    Also returns ``is_owner`` so the client can decide which controls to offer:
    members edit content and attributes but cannot delete the playlist or change
    who it is shared with.
    """
    access = await resolve_access(db, playlist_id, viewer_id)
    if access is None:
        return None
    playlist, _ = access
    items = await list_playlist_items(db, playlist["id"])
    return playlist, items, bool(playlist["is_owner"])


async def list_shared_with_user(
    db: Database,
    user_id: str | UUID,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    """Return one page of live playlists shared with ``user_id``.

    Playlists the viewer dismissed are excluded here and nowhere else: the owner
    still sees them, and sharing again brings them back.
    """
    viewer = _as_uuid(user_id)
    limit, offset = _clamp(limit, offset)
    schema_sql = db.schema_sql
    shared_from = (
        f"from {schema_sql}.user_playlist_shares s "
        f"join {schema_sql}.user_playlists p on p.id = s.playlist_id "
        f"join {schema_sql}.profiles owner on owner.id = p.user_id "
        f"where s.user_id = $1 and s.dismissed_at is null "
        f"and p.user_id <> $1 "
        f"and p.deleted_at is null"
    )

    total_row = await db.fetchrow(
        f"select count(*) as total {shared_from}", viewer
    )
    total = int(total_row["total"]) if total_row is not None else 0

    rows = await db.fetch(
        f"select {_playlist_columns(schema_sql)}, owner.email as owner_email "
        f"{shared_from} "
        f"order by p.updated_at desc, p.id desc limit $2 offset $3",
        viewer,
        limit,
        offset,
    )
    return [
        {**dict(row), "is_owner": False} for row in rows
    ], total


async def list_playlist_shares(
    db: Database,
    playlist_id: str | UUID,
    owner_id: str | UUID,
) -> list[dict[str, Any]]:
    """Return the accounts a playlist is shared with (owner only).

    Raises :class:`UserPlaylistNotFoundError` when the playlist is missing,
    soft-deleted, or owned by somebody else, which the router maps to a 404.
    """
    playlist = await get_user_playlist(db, playlist_id, owner_id)
    if playlist is None:
        raise UserPlaylistNotFoundError("Playlist not found.")
    rows = await db.fetch(
        f"select s.user_id, p.email, s.created_at, s.dismissed_at "
        f"from {db.schema_sql}.user_playlist_shares s "
        f"join {db.schema_sql}.profiles p on p.id = s.user_id "
        f"where s.playlist_id = $1 "
        f"order by s.created_at desc, p.email asc",
        playlist["id"],
    )
    return [dict(row) for row in rows]


async def share_playlist_with_email(
    db: Database,
    playlist_id: str | UUID,
    owner_id: str | UUID,
    email: str,
) -> dict[str, Any]:
    """Share an owned playlist with another approved account.

    The owner check happens first so a non-owner always sees the same 404 as a
    missing playlist. Unknown, unapproved, and self addresses raise
    :class:`ShareRecipientError` with one generic message; repeating a share is
    idempotent and revives a playlist the recipient had dismissed.
    """
    playlist = await get_user_playlist(db, playlist_id, owner_id)
    if playlist is None:
        raise UserPlaylistNotFoundError("Playlist not found.")

    candidate = email.strip() if isinstance(email, str) else ""
    target = None
    if candidate:
        target = await db.fetchrow(
            f"select id, email, is_approved from {db.schema_sql}.profiles "
            f"where lower(email) = lower($1)",
            candidate,
        )
    if (
        target is None
        or not bool(target["is_approved"])
        or target["id"] == playlist["user_id"]
    ):
        raise ShareRecipientError("That account cannot be added.")

    schema_sql = db.schema_sql
    record = await db.fetchrow(
        f"insert into {schema_sql}.user_playlist_shares "
        f"(playlist_id, user_id) values ($1, $2) "
        f"on conflict (playlist_id, user_id) do update set dismissed_at = null "
        f"returning user_id, created_at",
        playlist["id"],
        target["id"],
    )
    if record is None:  # pragma: no cover - INSERT ... RETURNING always returns
        raise RuntimeError("Playlist share insert returned no row.")
    return {
        "user_id": record["user_id"],
        "email": target["email"],
        "created_at": record["created_at"],
    }


async def unshare_playlist(
    db: Database,
    playlist_id: str | UUID,
    owner_id: str | UUID,
    target_user_id: str | UUID,
) -> bool:
    """Remove a share (owner only); ``False`` when it was not shared."""
    playlist = await get_user_playlist(db, playlist_id, owner_id)
    if playlist is None:
        raise UserPlaylistNotFoundError("Playlist not found.")
    removed = await db.fetchrow(
        f"delete from {db.schema_sql}.user_playlist_shares "
        f"where playlist_id = $1 and user_id = $2 "
        f"returning user_id",
        playlist["id"],
        _as_uuid(target_user_id),
    )
    return removed is not None


async def _lock_playlist(
    connection: Any,
    schema_sql: str,
    playlist_id: UUID,
    viewer_id: UUID,
) -> Access:
    """Lock the playlist row and report the caller's access level.

    The lock is what serializes two members adding at the same position: both
    transactions read the same ``max(position)`` only one at a time. Callers
    that need the owner specifically (delete, share management) check the
    returned level.
    """
    record = await connection.fetchrow(
        f"select p.user_id, (p.user_id = $2) as is_owner "
        f"from {schema_sql}.user_playlists p "
        f"where p.id = $1 and p.deleted_at is null "
        f"and {_access_predicate(schema_sql)} "
        f"for update",
        playlist_id,
        viewer_id,
    )
    if record is None:
        raise UserPlaylistNotFoundError("Playlist not found.")
    return "owner" if bool(record["is_owner"]) else "member"


async def add_track(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
    track_id: str | UUID,
) -> None:
    """Append one of the *caller's* visible tracks; already-present is a no-op.

    The caller may own the playlist or be one of its members, and the track is
    resolved against the caller's own library, so a member adds what they can
    actually see. What the item stores is the asset plus a snapshot of the
    metadata as the caller sees it.
    """
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    track = _as_uuid(track_id)
    schema_sql = db.schema_sql

    async with db.transaction() as connection:
        await _lock_playlist(connection, schema_sql, identifier, viewer)

        visible = await connection.fetchrow(
            f"select ut.asset_id, ut.custom_title, ut.custom_artist, "
            f"ut.custom_album "
            f"from {schema_sql}.user_tracks ut "
            f"join {schema_sql}.media_assets a on a.id = ut.asset_id "
            f"where ut.id = $1 and ut.user_id = $2 "
            f"and {_visible_track_predicate(schema_sql)}",
            track,
            viewer,
        )
        if visible is None:
            raise UserPlaylistTrackNotFoundError("Track not found.")

        await connection.execute(
            f"insert into {schema_sql}.user_playlist_tracks "
            f"(playlist_id, asset_id, added_by, custom_title, "
            f"custom_artist, custom_album, position) "
            f"select $1, $2, $3, $4, $5, $6, coalesce(max(t.position) + 1, 0) "
            f"from {schema_sql}.user_playlist_tracks t "
            f"where t.playlist_id = $1 "
            f"on conflict (playlist_id, asset_id) do nothing",
            identifier,
            visible["asset_id"],
            viewer,
            visible["custom_title"],
            visible["custom_artist"],
            visible["custom_album"],
        )
        await _touch_playlist(connection, schema_sql, identifier)


async def remove_track(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
    item_id: str | UUID,
) -> bool:
    """Remove one item and compact the remaining positions to ``0..n-1``."""
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    item = _as_uuid(item_id)
    schema_sql = db.schema_sql

    async with db.transaction() as connection:
        await _lock_playlist(connection, schema_sql, identifier, viewer)

        removed = await connection.fetchrow(
            f"delete from {schema_sql}.user_playlist_tracks "
            f"where playlist_id = $1 and id = $2 "
            f"returning id",
            identifier,
            item,
        )
        if removed is None:
            return False

        await connection.execute(
            f"update {schema_sql}.user_playlist_tracks t "
            f"set position = ranked.rn "
            f"from (select s.id, "
            f"row_number() over (order by s.position, s.id) - 1 as rn "
            f"from {schema_sql}.user_playlist_tracks s "
            f"where s.playlist_id = $1) ranked "
            f"where t.playlist_id = $1 "
            f"and t.id = ranked.id "
            f"and t.position <> ranked.rn",
            identifier,
        )
        await _touch_playlist(connection, schema_sql, identifier)
    return True


async def reorder_tracks(
    db: Database,
    playlist_id: str | UUID,
    user_id: str | UUID,
    item_ids: Iterable[str | UUID],
) -> None:
    """Rewrite the playlist's positions to exactly ``item_ids`` order.

    ``item_ids`` must be a permutation of the current membership; anything else
    raises :class:`InvalidTrackOrderError`. All position updates run in one
    transaction, which the deferred unique constraint makes safe.
    """
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    ordered = [_as_uuid(value) for value in item_ids]
    schema_sql = db.schema_sql

    async with db.transaction() as connection:
        await _lock_playlist(connection, schema_sql, identifier, viewer)

        rows = await connection.fetch(
            f"select t.id from {schema_sql}.user_playlist_tracks t "
            f"where t.playlist_id = $1 for update",
            identifier,
        )
        current = [row["id"] for row in rows]
        if len(ordered) != len(current) or set(ordered) != set(current):
            raise InvalidTrackOrderError(
                "Track order must contain every playlist track exactly once."
            )

        for position, item in enumerate(ordered):
            await connection.execute(
                f"update {schema_sql}.user_playlist_tracks "
                f"set position = $3 "
                f"where playlist_id = $1 and id = $2",
                identifier,
                item,
                position,
            )
        await _touch_playlist(connection, schema_sql, identifier)


async def _touch_playlist(
    connection: Any,
    schema_sql: str,
    playlist_id: UUID,
) -> None:
    """Bump ``updated_at`` so the owner's list re-sorts after a member's edit."""
    await connection.execute(
        f"update {schema_sql}.user_playlists "
        f"set updated_at = now() where id = $1",
        playlist_id,
    )


# -- cover art --------------------------------------------------------------


def cover_relative_path(
    user_id: str | UUID,
    playlist_id: str | UUID,
    extension: str,
) -> str:
    """Return the storage-relative path for a playlist portrait.

    Always rooted at the playlist's owner, whoever uploaded it, so a member's
    upload does not create a second copy under their own directory.
    """
    ext = extension.split(".")[-1].lower()
    if ext not in tracks.COVER_EXTENSIONS:
        raise ValueError("Unsupported cover extension.")
    return f"user-playlists/{_as_uuid(user_id)}/{_as_uuid(playlist_id)}.{ext}"


async def set_cover(
    db: Database,
    storage: Storage,
    playlist_id: str | UUID,
    user_id: str | UUID,
    *,
    content_type: str,
    data: str,
) -> str | None:
    """Validate, store, and record a portrait for an editable playlist.

    The owner and every member may set it. Returns the stored relative path, or
    ``None`` when the playlist is missing, soft-deleted, or not accessible to
    the caller.
    """
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    extension, payload = tracks.decode_cover(content_type, data)

    async with db.transaction() as connection:
        row = await connection.fetchrow(
            f"select p.id, p.user_id, p.cover_path "
            f"from {db.schema_sql}.user_playlists p "
            f"where p.id = $1 and p.deleted_at is null "
            f"and {_access_predicate(db.schema_sql)} "
            f"for update",
            identifier,
            viewer,
        )
        if row is None:
            return None
        owner = row["user_id"]
        relative = cover_relative_path(owner, identifier, extension)
        destination = storage.validate_relative_path(relative)
        previous = str(row["cover_path"] or "").strip() or None
        await asyncio.to_thread(destination.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(destination.write_bytes, payload)
        await connection.execute(
            f"update {db.schema_sql}.user_playlists "
            f"set cover_path = $2, updated_at = now() "
            f"where id = $1",
            identifier,
            relative,
        )

    if previous and previous != relative:
        try:
            await asyncio.to_thread(storage.delete_asset_file, previous)
        except (OSError, StorageError):
            pass
    return relative


async def delete_cover(
    db: Database,
    storage: Storage,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> bool:
    """Clear an editable playlist's portrait and remove the stored file."""
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    async with db.transaction() as connection:
        row = await connection.fetchrow(
            f"select p.id, p.cover_path "
            f"from {db.schema_sql}.user_playlists p "
            f"where p.id = $1 and p.deleted_at is null "
            f"and {_access_predicate(db.schema_sql)} "
            f"for update",
            identifier,
            viewer,
        )
        if row is None:
            return False
        previous = str(row["cover_path"] or "").strip() or None
        await connection.execute(
            f"update {db.schema_sql}.user_playlists "
            f"set cover_path = null, updated_at = now() "
            f"where id = $1",
            identifier,
        )

    if previous:
        try:
            await asyncio.to_thread(storage.delete_asset_file, previous)
        except (OSError, StorageError):
            pass
    return True


async def resolve_cover_path(
    db: Database,
    storage: Storage,
    playlist_id: str | UUID,
    user_id: str | UUID,
) -> Path | None:
    """Return the on-disk portrait for a playlist, rejecting unsafe paths."""
    identifier = _as_uuid(playlist_id)
    viewer = _as_uuid(user_id)
    schema_sql = db.schema_sql
    record = await db.fetchrow(
        f"select p.cover_path from {schema_sql}.user_playlists p "
        f"where p.id = $1 and p.deleted_at is null "
        f"and {_access_predicate(schema_sql)}",
        identifier,
        viewer,
    )
    if record is None:
        return None
    relative = (record["cover_path"] or "").strip()
    if not relative:
        return None
    try:
        path = storage.validate_relative_path(relative)
    except (OSError, StorageError):
        return None
    # ``validate_relative_path`` resolves symlinks, so check the lexical entry
    # too: a symlink planted at the cover path must never be served.
    lexical = storage.root.joinpath(*PurePosixPath(relative).parts)
    if path.is_symlink() or lexical.is_symlink() or not path.is_file():
        return None
    return path
