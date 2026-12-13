"""Service tests for curated playlists, collaborative editing and ordered items.

The fakes are queue-driven, so each test queues the rows the service will read
in call order. That keeps these tests on the real SQL string and the real
argument order without a database.
"""
from __future__ import annotations

import asyncio
from uuid import uuid4

import pytest

from backend.app.services import user_playlists
from backend.tests.v2.fakes import (
    FakeDatabase,
    user_playlist_row,
)


def run(coro):
    return asyncio.run(coro)


def access_row(user_id, *, is_owner: bool):
    """Row shape returned by ``resolve_access`` / ``_lock_playlist``."""
    return {"user_id": user_id, "is_owner": is_owner}


def item_row(asset_id=None, *, item_id=None):
    """A playlist item projected into the ``TrackOut`` shape."""
    return {
        "id": item_id or uuid4(),
        "asset_id": asset_id or uuid4(),
        "job_id": None,
        "canonical_id": "youtube:abc",
        "title": "Song",
        "artist": "",
        "album": "",
        "cover_path": None,
        "thumbnail_path": None,
        "duration_seconds": 100,
        "file_size_bytes": 1000,
        "output_ext": "m4a",
        "format_selector": "",
        "playlist_id": None,
        "status": "ready",
        "downloaded_at": None,
        "updated_at": None,
    }


def test_list_user_playlists_scopes_owner_and_counts_only_playable_items():
    owner = uuid4()
    row = user_playlist_row(user_id=owner, track_count=2)
    db = FakeDatabase()
    db.queue_fetchrow({"total": 1})
    db.queue_fetch([row])

    rows, total = run(
        user_playlists.list_user_playlists(db, owner, limit=10, offset=5)
    )

    assert rows == [row]
    assert total == 1

    total_query, total_args = db.calls[0][1], db.calls[0][2]
    assert 'from "public".user_playlists p' in total_query
    assert "p.user_id = $1" in total_query
    assert "p.deleted_at is null" in total_query
    assert total_args == (owner,)

    page_query, page_args = db.calls[1][1], db.calls[1][2]
    assert 'from "public".user_playlists p' in page_query
    assert "order by p.updated_at desc, p.id desc" in page_query
    assert "limit $2 offset $3" in page_query
    # The count follows the item's asset, not any user's library or jobs: a
    # member must see the same number the owner does.
    assert 'from "public".user_playlist_tracks t' in page_query
    assert 'join "public".media_assets a on a.id = t.asset_id' in page_query
    assert "t.playlist_id = p.id" in page_query
    assert "a.status = 'ready'" in page_query
    assert "user_tracks" not in page_query
    assert "download_jobs" not in page_query
    assert page_args == (owner, 10, 5)


def test_create_user_playlist_trims_name_and_description():
    owner = uuid4()
    created = user_playlist_row(user_id=owner, name="Chill", description="late")
    db = FakeDatabase()
    db.queue_fetchrow(created)

    row = run(
        user_playlists.create_user_playlist(
            db,
            owner,
            name="  Chill  ",
            description="  late  ",
        )
    )

    assert row == created
    query, args = db.calls[0][1], db.calls[0][2]
    assert 'insert into "public".user_playlists' in query
    assert "(user_id, name, description) values ($1, $2, $3)" in query
    assert "0 as track_count" in query
    assert args == (owner, "Chill", "late")


def test_create_user_playlist_defaults_a_missing_description_to_empty():
    owner = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(user_playlist_row(user_id=owner))

    run(
        user_playlists.create_user_playlist(
            db, owner, name="Mix", description=None
        )
    )

    assert db.calls[0][2] == (owner, "Mix", "")


@pytest.mark.parametrize(
    "name,description",
    [
        ("   ", ""),
        ("x" * 201, ""),
        ("Mix", "y" * 501),
    ],
)
def test_create_user_playlist_rejects_invalid_metadata(name, description):
    db = FakeDatabase()

    with pytest.raises(ValueError):
        run(
            user_playlists.create_user_playlist(
                db, uuid4(), name=name, description=description
            )
        )

    assert db.calls == []


def test_update_user_playlist_writes_only_the_provided_fields():
    owner = uuid4()
    playlist_id = uuid4()
    updated = user_playlist_row(playlist_id=playlist_id, name="Renamed")
    db = FakeDatabase()
    db.queue_fetchrow(updated)

    row = run(
        user_playlists.update_user_playlist(
            db, playlist_id, owner, {"name": "  Renamed  "}
        )
    )

    assert row == updated
    query, args = db.calls[0][1], db.calls[0][2]
    assert 'update "public".user_playlists p' in query
    assert "set updated_at = now(), name = $3" in query
    assert "description = " not in query
    assert "p.deleted_at is null" in query
    assert args == (playlist_id, owner, "Renamed")


def test_update_user_playlist_accepts_an_owner_or_a_member():
    owner = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(user_playlist_row(user_id=owner))

    run(
        user_playlists.update_user_playlist(
            db, uuid4(), uuid4(), {"description": "shared edit"}
        )
    )

    query = db.calls[0][1]
    assert "p.user_id = $2" in query
    assert 'from "public".user_playlist_shares s' in query
    assert "s.dismissed_at is null" in query


def test_update_user_playlist_rejects_an_empty_field_set():
    db = FakeDatabase()

    with pytest.raises(ValueError):
        run(
            user_playlists.update_user_playlist(
                db, uuid4(), uuid4(), {}
            )
        )

    assert db.calls == []


def test_update_user_playlist_returns_none_when_not_accessible():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    row = run(
        user_playlists.update_user_playlist(
            db, uuid4(), uuid4(), {"description": "new"}
        )
    )

    assert row is None
    assert "p.user_id = $2" in db.calls[0][1]


def test_delete_user_playlist_soft_deletes_the_owned_row():
    owner = uuid4()
    playlist_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow({"id": playlist_id})

    deleted = run(
        user_playlists.delete_user_playlist(db, playlist_id, owner)
    )

    assert deleted is True
    query, args = db.calls[0][1], db.calls[0][2]
    assert 'update "public".user_playlists set deleted_at = now()' in query
    assert "id = $1 and user_id = $2 and deleted_at is null" in query
    assert args == (playlist_id, owner)


def test_resolve_access_reports_the_owner():
    owner = uuid4()
    playlist = user_playlist_row(user_id=owner)
    db = FakeDatabase()
    db.queue_fetchrow({**playlist, "owner_email": "o@example.com", "is_owner": True})

    result = run(user_playlists.resolve_access(db, playlist["id"], owner))

    assert result is not None
    resolved, access = result
    assert access == "owner"
    assert resolved["is_owner"] is True
    query, args = db.calls[0][1], db.calls[0][2]
    assert "p.deleted_at is null" in query
    assert 'from "public".user_playlist_shares s' in query
    assert "s.dismissed_at is null" in query
    assert args == (playlist["id"], owner)


def test_resolve_access_reports_a_member():
    owner, member = uuid4(), uuid4()
    playlist = user_playlist_row(user_id=owner)
    db = FakeDatabase()
    db.queue_fetchrow({**playlist, "owner_email": "o@example.com", "is_owner": False})

    resolved, access = run(
        user_playlists.resolve_access(db, playlist["id"], member)
    )

    assert access == "member"
    assert resolved["is_owner"] is False


def test_resolve_access_returns_none_for_a_stranger():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    assert run(user_playlists.resolve_access(db, uuid4(), uuid4())) is None


def test_get_accessible_playlist_with_tracks_projects_items_in_position_order():
    owner = uuid4()
    playlist = user_playlist_row(user_id=owner, track_count=2)
    first, second = item_row(), item_row()
    db = FakeDatabase()
    db.queue_fetchrow({**playlist, "owner_email": "o@example.com", "is_owner": True})
    db.queue_fetch([first, second])

    result = run(
        user_playlists.get_accessible_playlist_with_tracks(
            db, playlist["id"], owner
        )
    )

    assert result is not None
    returned_playlist, items, is_owner = result
    assert returned_playlist["is_owner"] is True
    assert is_owner is True
    assert [item["id"] for item in items] == [first["id"], second["id"]]

    items_query, items_args = db.calls[1][1], db.calls[1][2]
    # Items come from the item table joined to the asset, never from a user's
    # library: that is what lets a member play a song they never downloaded.
    assert 'from "public".user_playlist_tracks t' in items_query
    assert 'join "public".media_assets a on a.id = t.asset_id' in items_query
    assert "a.status = 'ready'" in items_query
    assert "order by t.position asc, t.id asc" in items_query
    assert "null::uuid as job_id" in items_query
    assert "ut." not in items_query
    assert items_args == (playlist["id"],)


def test_get_accessible_playlist_with_tracks_returns_none_when_not_accessible():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    assert (
        run(
            user_playlists.get_accessible_playlist_with_tracks(
                db, uuid4(), uuid4()
            )
        )
        is None
    )
    assert len(db.calls) == 1


def test_add_track_appends_at_the_end_idempotently():
    owner = uuid4()
    playlist_id = uuid4()
    track_id = uuid4()
    asset_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=True))
    db.queue_fetchrow(
        {
            "asset_id": asset_id,
            "custom_title": "My Song",
            "custom_artist": "Artist",
            "custom_album": "Album",
        }
    )
    db.queue_execute("INSERT 0 1")
    db.queue_execute("UPDATE 1")

    run(user_playlists.add_track(db, playlist_id, owner, track_id))

    assert db.connection.transactions == 1
    assert db.connection.commits == 1
    assert db.connection.rollbacks == 0

    lock_query, lock_args = db.calls[0][1], db.calls[0][2]
    assert 'from "public".user_playlists p' in lock_query
    assert "p.id = $1" in lock_query
    assert "p.deleted_at is null" in lock_query
    assert 'from "public".user_playlist_shares s' in lock_query
    assert "for update" in lock_query
    assert lock_args == (playlist_id, owner)

    # The track is resolved against the *caller's* library, so a member can only
    # add what they can actually see.
    visible_query, visible_args = db.calls[1][1], db.calls[1][2]
    assert 'from "public".user_tracks ut' in visible_query
    assert 'join "public".media_assets a on a.id = ut.asset_id' in visible_query
    assert "ut.id = $1 and ut.user_id = $2" in visible_query
    assert "ut.deleted_at is null" in visible_query
    assert "a.status = 'ready'" in visible_query
    assert "j.library_hidden = false" in visible_query
    assert visible_args == (track_id, owner)

    insert_query, insert_args = db.calls[2][1], db.calls[2][2]
    assert 'insert into "public".user_playlist_tracks' in insert_query
    assert "(playlist_id, asset_id, added_by" in insert_query
    assert "select $1, $2, $3, $4, $5, $6, coalesce(max(t.position) + 1, 0)" in (
        insert_query
    )
    assert "on conflict (playlist_id, asset_id) do nothing" in insert_query
    assert insert_args == (playlist_id, asset_id, owner, "My Song", "Artist", "Album")

    assert 'update "public".user_playlists' in db.calls[3][1]
    assert db.calls[3][2] == (playlist_id,)


def test_add_track_lets_a_member_append_their_own_track():
    owner, member = uuid4(), uuid4()
    playlist_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=False))
    db.queue_fetchrow(
        {
            "asset_id": uuid4(),
            "custom_title": "",
            "custom_artist": "",
            "custom_album": "",
        }
    )
    db.queue_execute("INSERT 0 1", "UPDATE 1")

    run(user_playlists.add_track(db, playlist_id, member, uuid4()))

    assert db.calls[0][2] == (playlist_id, member)
    assert db.calls[1][2][1] == member
    # added_by records who appended the item, not the playlist owner.
    assert db.calls[2][2][2] == member


def test_add_track_rejects_a_track_that_is_not_owned_or_visible():
    db = FakeDatabase()
    db.queue_fetchrow(access_row(uuid4(), is_owner=True))
    db.queue_fetchrow(None)

    with pytest.raises(user_playlists.UserPlaylistTrackNotFoundError):
        run(user_playlists.add_track(db, uuid4(), uuid4(), uuid4()))

    assert db.connection.transactions == 1
    assert db.connection.rollbacks == 1
    assert all(call[0] != "execute" for call in db.calls)


def test_add_track_rejects_a_foreign_or_deleted_playlist():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    with pytest.raises(user_playlists.UserPlaylistNotFoundError):
        run(user_playlists.add_track(db, uuid4(), uuid4(), uuid4()))

    assert db.connection.rollbacks == 1
    assert len(db.calls) == 1


def test_remove_track_compacts_the_remaining_positions():
    owner = uuid4()
    playlist_id = uuid4()
    item_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=True))
    db.queue_fetchrow({"id": item_id})
    db.queue_execute("DELETE 1")
    db.queue_execute("UPDATE 2")
    db.queue_execute("UPDATE 1")

    removed = run(
        user_playlists.remove_track(db, playlist_id, owner, item_id)
    )

    assert removed is True
    assert db.connection.transactions == 1
    assert db.connection.commits == 1

    delete_query, delete_args = db.calls[1][1], db.calls[1][2]
    assert 'delete from "public".user_playlist_tracks' in delete_query
    assert "playlist_id = $1 and id = $2" in delete_query
    assert delete_args == (playlist_id, item_id)

    compact_query, compact_args = db.calls[2][1], db.calls[2][2]
    assert 'update "public".user_playlist_tracks t' in compact_query
    assert "set position = ranked.rn" in compact_query
    assert "row_number() over (order by s.position, s.id) - 1 as rn" in compact_query
    assert "t.position <> ranked.rn" in compact_query
    assert compact_args == (playlist_id,)
    assert db.calls[3][2] == (playlist_id,)


def test_remove_track_returns_false_when_the_item_is_unknown():
    playlist_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(uuid4(), is_owner=True))
    db.queue_fetchrow(None)

    removed = run(
        user_playlists.remove_track(db, playlist_id, uuid4(), uuid4())
    )

    assert removed is False
    assert len(db.calls) == 2
    assert db.connection.commits == 1


def test_reorder_tracks_rewrites_positions_in_one_transaction():
    owner = uuid4()
    playlist_id = uuid4()
    first, second, third = uuid4(), uuid4(), uuid4()
    requested = [third, first, second]
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=True))
    db.queue_fetch([{"id": first}, {"id": second}, {"id": third}])
    db.queue_execute(*["UPDATE 1"] * 4)

    run(user_playlists.reorder_tracks(db, playlist_id, owner, requested))

    assert db.connection.transactions == 1
    assert db.connection.commits == 1
    assert db.connection.rollbacks == 0

    lock_query = db.calls[0][1]
    assert 'from "public".user_playlists p' in lock_query
    assert "for update" in lock_query

    membership_query = db.calls[1][1]
    assert 'from "public".user_playlist_tracks t' in membership_query
    assert "where t.playlist_id = $1 for update" in membership_query

    updates = [call for call in db.calls if call[0] == "execute"]
    assert len(updates) == 4
    for position, item in enumerate(requested):
        query, args = updates[position][1], updates[position][2]
        assert 'update "public".user_playlist_tracks' in query
        assert "set position = $3 where playlist_id = $1 and id = $2" in query
        assert args == (playlist_id, item, position)
    assert 'update "public".user_playlists' in updates[3][1]
    assert updates[3][2] == (playlist_id,)


@pytest.mark.parametrize(
    "requested_factory",
    [
        lambda ids: [ids[0], ids[1]],
        lambda ids: [ids[0], ids[0], ids[1]],
        lambda ids: [ids[0], ids[1], uuid4()],
    ],
)
def test_reorder_tracks_rejects_orders_that_are_not_a_permutation(
    requested_factory,
):
    ids = [uuid4(), uuid4(), uuid4()]
    db = FakeDatabase()
    db.queue_fetchrow(access_row(uuid4(), is_owner=True))
    db.queue_fetch([{"id": value} for value in ids])

    with pytest.raises(user_playlists.InvalidTrackOrderError):
        run(
            user_playlists.reorder_tracks(
                db, uuid4(), uuid4(), requested_factory(ids)
            )
        )

    assert db.connection.transactions == 1
    assert db.connection.rollbacks == 1
    assert all(call[0] != "execute" for call in db.calls)


def test_reorder_tracks_rejects_a_foreign_or_deleted_playlist():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    with pytest.raises(user_playlists.UserPlaylistNotFoundError):
        run(
            user_playlists.reorder_tracks(
                db, uuid4(), uuid4(), [uuid4()]
            )
        )

    assert db.connection.rollbacks == 1
    assert len(db.calls) == 1


def test_list_user_playlists_clamps_pagination():
    owner = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow({"total": 0})
    db.queue_fetch([])

    rows, total = run(
        user_playlists.list_user_playlists(
            db, owner, limit=10_000, offset=-5
        )
    )

    assert rows == []
    assert total == 0
    assert db.calls[0][2] == (owner,)
    assert db.calls[1][2] == (owner, user_playlists.MAX_PAGE_SIZE, 0)


def test_remove_track_rejects_a_foreign_or_deleted_playlist():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    with pytest.raises(user_playlists.UserPlaylistNotFoundError):
        run(user_playlists.remove_track(db, uuid4(), uuid4(), uuid4()))

    assert db.connection.transactions == 1
    assert db.connection.rollbacks == 1
    assert all(call[0] != "delete" for call in db.calls)


def test_reorder_tracks_rejects_an_empty_order_for_a_non_empty_playlist():
    ids = [uuid4(), uuid4()]
    db = FakeDatabase()
    db.queue_fetchrow(access_row(uuid4(), is_owner=True))
    db.queue_fetch([{"id": value} for value in ids])

    with pytest.raises(user_playlists.InvalidTrackOrderError):
        run(user_playlists.reorder_tracks(db, uuid4(), uuid4(), []))

    assert db.connection.rollbacks == 1
    assert all(call[0] != "execute" for call in db.calls)


def test_reorder_tracks_accepts_an_empty_order_for_an_empty_playlist():
    playlist_id = uuid4()
    owner = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=True))
    db.queue_fetch([])
    db.queue_execute("UPDATE 1")

    run(user_playlists.reorder_tracks(db, playlist_id, owner, []))

    assert db.connection.commits == 1
    assert db.connection.rollbacks == 0
    updates = [call for call in db.calls if call[0] == "execute"]
    assert len(updates) == 1
    assert 'update "public".user_playlists' in updates[0][1]
    assert updates[0][2] == (playlist_id,)
    assert all("set position" not in call[1] for call in db.calls)


# -- removal semantics ------------------------------------------------------


def test_dismiss_shared_playlist_stamps_the_share_row():
    playlist_id, member = uuid4(), uuid4()
    db = FakeDatabase()
    db.queue_fetchrow({"user_id": member})

    dismissed = run(
        user_playlists.dismiss_shared_playlist(db, playlist_id, member)
    )

    assert dismissed is True
    query, args = db.calls[0][1], db.calls[0][2]
    assert 'update "public".user_playlist_shares' in query
    assert "dismissed_at = coalesce(dismissed_at, now())" in query
    assert "playlist_id = $1 and user_id = $2" in query
    assert args == (playlist_id, member)


def test_dismiss_shared_playlist_reports_unknown_shares():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    assert (
        run(user_playlists.dismiss_shared_playlist(db, uuid4(), uuid4()))
        is False
    )


def test_remove_playlist_for_viewer_deletes_it_for_the_owner():
    owner = uuid4()
    playlist_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=True))
    db.queue_fetchrow({"id": playlist_id})

    assert (
        run(user_playlists.remove_playlist_for_viewer(db, playlist_id, owner))
        is True
    )
    # The owner's delete touches the playlist row itself...
    assert 'update "public".user_playlists set deleted_at' in db.calls[1][1]
    assert "user_playlist_shares" not in db.calls[1][1]


def test_remove_playlist_for_viewer_only_hides_it_for_a_member():
    owner, member = uuid4(), uuid4()
    playlist_id = uuid4()
    db = FakeDatabase()
    db.queue_fetchrow(access_row(owner, is_owner=False))
    db.queue_fetchrow({"user_id": member})

    assert (
        run(user_playlists.remove_playlist_for_viewer(db, playlist_id, member))
        is True
    )
    # ...while a member's "delete" only stamps their own share row, so the
    # playlist survives for the owner and everybody else.
    assert 'update "public".user_playlist_shares' in db.calls[1][1]
    assert "deleted_at" not in db.calls[1][1]
    assert db.calls[1][2] == (playlist_id, member)


def test_remove_playlist_for_viewer_returns_false_for_a_stranger():
    db = FakeDatabase()
    db.queue_fetchrow(None)

    assert (
        run(user_playlists.remove_playlist_for_viewer(db, uuid4(), uuid4()))
        is False
    )
    assert len(db.calls) == 1
