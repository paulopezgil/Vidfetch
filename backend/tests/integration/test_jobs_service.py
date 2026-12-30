"""Real-PostgreSQL tests for the durable job queue.

Covers idempotent creation under concurrency, pagination/filtering, atomic
worker claims, stale-lease recovery, and cancellation transitions.
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from backend.app.core.db import create_pool
from backend.app.services import jobs
from backend.tests.integration.conftest import (
    cleanup_test_data,
    create_profile,
)

pytestmark = pytest.mark.integration


def test_concurrent_idempotent_creates_share_one_row(db_run, integration_settings):
    async def scenario(db):
        profile = await create_profile(db)
        second = await create_pool(integration_settings, min_size=1, max_size=2)
        try:
            async def create(connection):
                return await jobs.create_job(
                    connection,
                    user_id=profile["id"],
                    source_url="https://example.test/video",
                    title="Idempotent",
                    options_hash="a" * 64,
                    idempotency_key="save-click-1",
                )

            first, other = await asyncio.gather(create(db), create(second))
            assert first["id"] == other["id"]

            rows = await db.fetch(
                f"select id from {db.schema_sql}.download_jobs where user_id = $1",
                profile["id"],
            )
            assert [row["id"] for row in rows] == [first["id"]]

            # The unique index is per user: another owner may reuse the key.
            other_user = await create_profile(db)
            try:
                distinct = await jobs.create_job(
                    db,
                    user_id=other_user["id"],
                    source_url="https://example.test/video",
                    options_hash="b" * 64,
                    idempotency_key="save-click-1",
                )
                assert distinct["id"] != first["id"]
            finally:
                await cleanup_test_data(db, profiles=[other_user])
        finally:
            await second.close()
            await cleanup_test_data(db, profiles=[profile])

    db_run(scenario)


def test_list_jobs_filters_status_and_paginates_newest_first(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        other = await create_profile(db)
        created: list[dict] = []
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        try:
            for index, status in enumerate(
                ["queued", "ready", "failed", "ready", "queued"]
            ):
                job = await jobs.create_job(
                    db,
                    user_id=owner["id"],
                    source_url=f"https://example.test/{index}",
                    title=f"Job {index}",
                    options_hash=f"{index:064d}",
                )
                # created_at is not writable through the service; set it
                # directly so ordering is deterministic.
                await db.execute(
                    f"update {db.schema_sql}.download_jobs "
                    "set status = $2, created_at = $3 where id = $1",
                    job["id"],
                    status,
                    base + timedelta(minutes=index),
                )
                created.append({**job, "status": status})

            everything, total = await jobs.list_jobs(db, owner["id"], limit=10)
            assert total == 5
            assert [row["id"] for row in everything] == [
                row["id"] for row in reversed(created)
            ]

            ready, ready_total = await jobs.list_jobs(
                db, owner["id"], status="ready", limit=1, offset=0
            )
            assert ready_total == 2
            assert len(ready) == 1
            assert ready[0]["status"] == "ready"
            assert ready[0]["id"] == created[3]["id"]  # newest ready

            page_two, _ = await jobs.list_jobs(
                db, owner["id"], status="ready", limit=1, offset=1
            )
            assert [row["id"] for row in page_two] == [created[1]["id"]]

            # An unowned job never leaks into another user's history.
            assert (await jobs.list_jobs(db, other["id"]))[1] == 0

            # Limits clamp to the documented range.
            clamped, _ = await jobs.list_jobs(db, owner["id"], limit=10_000)
            assert len(clamped) == 5

            with pytest.raises(ValueError):
                await jobs.list_jobs(db, owner["id"], status="bogus")
        finally:
            await cleanup_test_data(db, profiles=[owner, other])

    db_run(scenario)


def test_claim_next_job_is_atomic_between_two_workers(db_run, integration_settings):
    async def scenario(db):
        owner = await create_profile(db)
        second = await create_pool(integration_settings, min_size=1, max_size=2)
        try:
            ids = set()
            for index in range(2):
                job = await jobs.create_job(
                    db,
                    user_id=owner["id"],
                    source_url=f"https://example.test/{index}",
                    options_hash=f"{index:064d}",
                )
                ids.add(job["id"])

            first, other = await asyncio.gather(
                jobs.claim_next_job(db), jobs.claim_next_job(second)
            )
            claimed = {row["id"] for row in (first, other) if row is not None}
            assert claimed == ids
            for row in (first, other):
                assert row["status"] == "resolving"
                assert row["started_at"] is not None

            assert await jobs.claim_next_job(db) is None
        finally:
            await second.close()
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_recover_stale_jobs_requeues_only_expired_work(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            # ``updated_at`` is maintained by a BEFORE UPDATE trigger, so a
            # stale row is seeded directly at insert time (the trigger only
            # touches UPDATEs). This represents a worker that died an hour ago.
            stale = await db.fetchrow(
                f"insert into {db.schema_sql}.download_jobs "
                "(user_id, source_url, options_hash, status, attempts, "
                "created_at, updated_at) "
                "values ($1, $2, $3, 'downloading', 2, "
                "now() - interval '1 hour', now() - interval '1 hour') "
                "returning id",
                owner["id"],
                "https://example.test/stale",
                "s" * 64,
            )
            fresh = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/fresh",
                options_hash="f" * 64,
            )
            await jobs.update_job(db, fresh["id"], status="downloading")

            recovered = await jobs.recover_stale_jobs(db, lease_seconds=60)
            assert recovered == 1

            stale_row = await jobs.get_job(db, stale["id"], owner["id"])
            assert stale_row["status"] == "queued"
            assert stale_row["attempts"] == 3
            assert stale_row["started_at"] is None
            assert stale_row["error"] == ""

            fresh_row = await jobs.get_job(db, fresh["id"], owner["id"])
            assert fresh_row["status"] == "downloading"
            assert fresh_row["attempts"] == 0
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_request_cancel_differs_for_queued_and_running_jobs(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            queued = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/queued",
                options_hash="q" * 64,
            )
            running = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/running",
                options_hash="r" * 64,
            )
            await jobs.update_job(db, running["id"], status="downloading")

            cancelled = await jobs.request_cancel(db, queued["id"])
            assert cancelled["status"] == "cancelled"
            assert cancelled["cancel_requested"] is True
            assert cancelled["completed_at"] is not None

            flagged = await jobs.request_cancel(db, running["id"])
            assert flagged["status"] == "downloading"
            assert flagged["cancel_requested"] is True
            assert flagged["completed_at"] is None

            # Finishing the running job records the cancellation.
            finished = await jobs.mark_cancelled(db, running["id"])
            assert finished["status"] == "cancelled"
            assert finished["cancel_requested"] is True
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_mark_failed_bounds_the_stored_message(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            job = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/x",
                options_hash="e" * 64,
            )
            failed = await jobs.mark_failed(db, job["id"], "boom " * 400)
            assert failed["status"] == "failed"
            assert len(failed["error"]) == 500
            assert failed["completed_at"] is not None
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


# ---------------------------------------------------------------------------
# retry, delete and the playlist item tally (#49)
# ---------------------------------------------------------------------------


async def _make_playlist(db, owner) -> dict:
    """Insert a playlist row owned by ``owner``."""
    record = await db.fetchrow(
        f"insert into {db.schema_sql}.playlists "
        "(user_id, canonical_id, source_url, title, options_hash, "
        "format_selector, item_count) "
        "values ($1, $2, $3, $4, $5, $6, $7) returning id",
        owner["id"],
        f"youtube-playlist:{uuid4()}",
        "https://example.test/playlist",
        "A playlist",
        "a" * 64,
        "mp3",
        2,
    )
    assert record is not None
    return dict(record)


async def _make_item(db, owner, playlist, *, position: int, status: str) -> dict:
    return await jobs.record_playlist_item_job(
        db,
        user_id=owner["id"],
        playlist_id=playlist["id"],
        source_url=f"https://example.test/watch?v={position}",
        title=f"Song {position}",
        options_hash="a" * 64,
        format_selector="mp3",
        status=status,
        item_index=position,
        item_count=2,
    )


def test_delete_removes_a_playlist_job_with_its_item_rows_only(db_run):
    """#49: the children delete must fire, and only for that playlist."""

    async def scenario(db):
        owner = await create_profile(db)
        other = await create_profile(db)
        try:
            playlist = await _make_playlist(db, owner)
            parent = await jobs.create_job(
                db,
                user_id=owner["id"],
                kind="playlist",
                source_url="https://example.test/playlist",
                title="A playlist",
                options_hash="a" * 64,
                playlist_id=playlist["id"],
            )
            await jobs.update_job(db, parent["id"], status="failed")
            await _make_item(db, owner, playlist, position=1, status="ready")
            await _make_item(db, owner, playlist, position=2, status="failed")

            # A per-item row of another user's run, and an unrelated download.
            await _make_item(db, other, playlist, position=1, status="failed")
            keep = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/watch?v=single",
                options_hash="b" * 64,
            )

            assert await jobs.delete_job(db, parent["id"], owner["id"]) is True

            remaining = await db.fetch(
                f"select id, kind, user_id from {db.schema_sql}.download_jobs "
                f"where playlist_id = $1 order by kind",
                playlist["id"],
            )
            rows = [dict(row) for row in remaining]
            # Only the other user's item row survives for this playlist.
            assert [row["kind"] for row in rows] == ["playlist_item"]
            assert rows[0]["user_id"] == other["id"]

            still_there = await db.fetchrow(
                f"select id from {db.schema_sql}.download_jobs where id = $1",
                keep["id"],
            )
            assert still_there is not None
        finally:
            await cleanup_test_data(db, profiles=[owner, other])

    db_run(scenario)


def test_delete_refuses_a_job_that_is_not_removable(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            job = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/ready",
                options_hash="c" * 64,
            )
            await jobs.update_job(db, job["id"], status="ready")

            assert await jobs.delete_job(db, job["id"], owner["id"]) is False
            assert await jobs.get_job(db, job["id"], user_id=owner["id"]) is not None
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_retry_requeues_a_failed_job_and_refuses_a_per_item_row(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            job = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/retry",
                options_hash="d" * 64,
            )
            await jobs.update_job(db, job["id"], status="failed", attempts=1)

            requeued = await jobs.retry_job(db, job["id"], owner["id"])
            assert requeued["status"] == "queued"
            assert requeued["attempts"] == 0
            assert requeued["error"] == ""

            playlist = await _make_playlist(db, owner)
            item = await jobs.record_playlist_item_job(
                db,
                user_id=owner["id"],
                playlist_id=playlist["id"],
                source_url="https://example.test/watch?v=1",
                title="Song 1",
                options_hash="d" * 64,
                status="failed",
                item_index=1,
                item_count=2,
            )
            # The dispatcher would only fail it again: the service refuses.
            assert await jobs.retry_job(db, item["id"], owner["id"]) is None
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_requeue_settles_a_cancelled_job_instead_of_queueing_it(db_run):
    """#49: a cancel during the failed attempt must not come back as queued."""

    async def scenario(db):
        owner = await create_profile(db)
        try:
            cancelled = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/cancelled",
                options_hash="e" * 64,
            )
            await jobs.update_job(
                db,
                cancelled["id"],
                status="downloading",
                cancel_requested=True,
            )

            row = await jobs.requeue_job(db, cancelled["id"])

            assert row["status"] == "cancelled"
            assert row["cancel_requested"] is True
            assert row["attempts"] == 1
            assert row["completed_at"] is not None

            # An uncancelled job is re-queued as usual.
            plain = await jobs.create_job(
                db,
                user_id=owner["id"],
                source_url="https://example.test/plain",
                options_hash="f" * 64,
            )
            await jobs.update_job(db, plain["id"], status="downloading")
            requeued = await jobs.requeue_job(db, plain["id"])
            assert requeued["status"] == "queued"
            assert requeued["completed_at"] is None
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)


def test_list_jobs_reports_the_playlist_item_tally(db_run):
    async def scenario(db):
        owner = await create_profile(db)
        try:
            playlist = await _make_playlist(db, owner)
            await jobs.create_job(
                db,
                user_id=owner["id"],
                kind="playlist",
                source_url="https://example.test/playlist",
                title="A playlist",
                options_hash="a" * 64,
                playlist_id=playlist["id"],
            )
            await _make_item(db, owner, playlist, position=1, status="ready")
            await _make_item(db, owner, playlist, position=2, status="failed")

            rows, total = await jobs.list_jobs(db, owner["id"])
            assert total == 1
            assert rows[0]["ready_item_count"] == 1
            assert rows[0]["failed_item_count"] == 1

            # A per-item child row reports no tally of its own.
            item_rows = await db.fetch(
                f"select {jobs.select_columns(db.schema_sql)} "
                f"from {db.schema_sql}.download_jobs "
                f"where kind = 'playlist_item' order by item_index limit 1"
            )
            assert dict(item_rows[0])["ready_item_count"] == 0
        finally:
            await cleanup_test_data(db, profiles=[owner])

    db_run(scenario)
