"""Real-PostgreSQL coverage for playlist downloads that must not duplicate.

Issue #32: re-downloading a playlist (or a song that is already in one) must
reuse the shared media cache and must not add a second asset, a second job or a
second library entry per track. This drives the real ``Worker`` against the real
repository layer with a fake yt-dlp, so the claim/lease/reconcile SQL that runs
here is the one that ships.
"""
from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from backend.app.core.config import Settings
from backend.app.services import jobs, library
from backend.app.services import ytdlp as ytdlp_service
from backend.app.services.options import options_hash
from backend.app.services.worker import Worker
from backend.tests.integration.conftest import cleanup_test_data, create_profile

pytestmark = pytest.mark.integration

FORMAT = "mp3"
PLAYLIST_URL = "https://example.test/playlist"
SONG_CANONICALS = ["youtube:dedupe-a", "youtube:dedupe-b"]

ENTRIES = [
    {
        "canonical_id": "youtube:dedupe-a",
        "source_url": "https://example.test/dedupe-a",
        "title": "Song A",
    },
    {
        "canonical_id": "youtube:dedupe-b",
        "source_url": "https://example.test/dedupe-b",
        "title": "Song B",
    },
]


def _playlist_info():
    return {
        "type": "playlist",
        "id": "PL32",
        "title": "Playlist",
        "canonical_id": "youtube:PL32",
        "extractor_key": "youtube",
        "channel": "Channel",
        "thumbnail": None,
        "item_count": len(ENTRIES),
        "truncated": False,
        "entries": [
            {
                "id": entry["canonical_id"].split(":", 1)[-1],
                "title": entry["title"],
                "url": entry["source_url"],
                "canonical_id": entry["canonical_id"],
                "channel": "Channel",
                "duration": 30,
                "thumbnail": None,
            }
            for entry in ENTRIES
        ],
    }


def _video_info(url):
    canonical = next(
        (
            entry["canonical_id"]
            for entry in ENTRIES
            if entry["source_url"] == url
        ),
        "youtube:dedupe-a",
    )
    return {
        "type": "video",
        "id": canonical.split(":", 1)[-1],
        "title": "Song",
        "canonical_id": canonical,
        "extractor_key": "youtube",
        "channel": "Channel",
        "duration": 30,
        "thumbnail": None,
        "webpage_url": url,
    }


def _fake_ytdlp(*, fail_first=()):
    """A yt-dlp double: one flat playlist, real files on disk.

    ``fail_first`` lists source URLs whose *first* download raises a transient
    ``DownloadError``; the worker's retry then succeeds — the real one, with
    the real claim/lease SQL.
    """
    calls: list[str] = []
    failures_left = {url: 1 for url in fail_first}

    def get_info(url, settings):
        if url == PLAYLIST_URL:
            return _playlist_info()
        return _video_info(url)

    def download_video(
        url,
        fmt,
        embed_subs,
        workdir,
        progress_cb,
        cancel,
        settings,
        album="",
        cover=None,
    ):
        calls.append(url)
        if failures_left.get(url, 0) > 0:
            failures_left[url] -= 1
            raise ytdlp_service.DownloadError(
                "Network error while contacting the site."
            )
        progress_cb({"status": "downloading", "percent": 50.0})
        path = Path(workdir) / "audio.mp3"
        path.write_bytes(f"bytes:{url}".encode("utf-8"))
        progress_cb({"status": "downloading", "percent": 100.0})
        return {
            "id": url.rsplit("/", 1)[-1],
            "title": _video_info(url)["title"],
            "filepath": str(path),
            "thumbnail": None,
            "ext": "mp3",
            "canonical_id": "",
            "extractor_key": "youtube",
        }

    download_video.calls = calls
    return SimpleNamespace(
        get_info=get_info,
        download_video=download_video,
        download_thumbnail=lambda url, dest, settings: False,
        parse_intent=ytdlp_service.parse_intent,
        redact_sensitive=ytdlp_service.redact_sensitive,
        DownloadError=ytdlp_service.DownloadError,
        DownloadCancelled=ytdlp_service.DownloadCancelled,
    )


def _settings(database_url, storage):
    return Settings.from_env(
        {
            "ENVIRONMENT": "test",
            "DATABASE_URL": database_url,
            "DOWNLOAD_DIR": str(storage.root),
        }
    )


def _worker(db, storage, settings, *, ytdlp=None):
    return Worker(
        settings,
        db,
        storage,
        ytdlp=ytdlp or _fake_ytdlp(),
        poll_interval=0.01,
        progress_interval=0.01,
        lease_renew_seconds=30,
        wait_timeout=5,
        item_retry_backoff=0.001,
    )


async def _run_playlist_download(
    db, storage, settings, user_id, *, ytdlp=None
):
    """Queue one playlist job and run the worker on it to a terminal state."""
    job = await jobs.create_job(
        db,
        user_id=user_id,
        kind="playlist",
        source_url=PLAYLIST_URL,
        title="",
        options_hash=options_hash(FORMAT, False, {"kind": "playlist"}),
        format_selector=FORMAT,
    )
    await _worker(db, storage, settings, ytdlp=ytdlp).process_job(job)
    row = await jobs.get_job(db, job["id"])
    assert row is not None
    return row


async def _count(db, query, *args):
    record = await db.fetchrow(query, *args)
    return int(record["total"]) if record is not None else 0


async def _snapshot(db, user_id):
    assets = await _count(
        db,
        f"select count(*) as total from {db.schema_sql}.media_assets "
        "where canonical_id = any($1::text[])",
        SONG_CANONICALS,
    )
    item_jobs = await _count(
        db,
        f"select count(*) as total from {db.schema_sql}.download_jobs "
        "where user_id = $1 and kind = 'playlist_item'",
        user_id,
    )
    playlists = await _count(
        db,
        f"select count(*) as total from {db.schema_sql}.playlists "
        "where user_id = $1",
        user_id,
    )
    playlist_items = await _count(
        db,
        f"select count(*) as total from {db.schema_sql}.playlist_items pi "
        f"join {db.schema_sql}.playlists p on pi.playlist_id = p.id "
        "where p.user_id = $1",
        user_id,
    )
    tracks = await _count(
        db,
        f"select count(*) as total from {db.schema_sql}.user_tracks "
        "where user_id = $1",
        user_id,
    )
    rows, library_total = await library.list_library(db, user_id)
    return {
        "assets": assets,
        "item_jobs": item_jobs,
        "playlists": playlists,
        "playlist_items": playlist_items,
        "tracks": tracks,
        "library_total": library_total,
        "library_assets": sorted(str(row["asset_id"]) for row in rows),
    }


def test_redownloading_a_playlist_reuses_one_asset_per_track(
    db_run, database_url, media_storage
):
    async def scenario(db):
        owner = await create_profile(db)
        settings = _settings(database_url, media_storage)
        try:
            first_job = await _run_playlist_download(
                db, media_storage, settings, owner["id"]
            )
            assert first_job["status"] == "ready", first_job["error"]
            first = await _snapshot(db, owner["id"])
            assert first["assets"] == 2
            assert first["playlists"] == 1
            assert first["playlist_items"] == 2
            assert first["item_jobs"] == 2
            assert first["tracks"] == 2
            assert first["library_total"] == 2

            # A re-download is a new playlist job, but the shared cache, the
            # per-item rows and the library must not grow.
            second_job = await _run_playlist_download(
                db, media_storage, settings, owner["id"]
            )
            assert second_job["status"] == "ready", second_job["error"]
            second = await _snapshot(db, owner["id"])

            assert second["assets"] == 2
            assert second["playlists"] == 1
            assert second["playlist_items"] == 2
            assert second["item_jobs"] == 2
            assert second["tracks"] == 2
            assert second["library_total"] == 2
            assert second["library_assets"] == first["library_assets"]
        finally:
            await cleanup_test_data(
                db, profiles=[owner], canonical_ids=SONG_CANONICALS
            )

    db_run(scenario)


def test_a_direct_song_download_reuses_the_playlist_asset(
    db_run, database_url, media_storage
):
    """The direct job and the playlist item must hash to one cache key."""

    async def scenario(db):
        owner = await create_profile(db)
        settings = _settings(database_url, media_storage)
        try:
            playlist_job = await _run_playlist_download(
                db, media_storage, settings, owner["id"]
            )
            assert playlist_job["status"] == "ready", playlist_job["error"]
            after_playlist = await _snapshot(db, owner["id"])
            assert after_playlist["assets"] == 2

            direct = await jobs.create_job(
                db,
                user_id=owner["id"],
                kind="video",
                source_url="https://example.test/dedupe-a",
                title="",
                options_hash=options_hash(FORMAT, False, {"kind": "video"}),
                format_selector=FORMAT,
            )
            await _worker(db, media_storage, settings).process_job(direct)
            direct_row = await jobs.get_job(db, direct["id"])
            assert direct_row is not None
            assert direct_row["status"] == "ready", direct_row["error"]

            after_direct = await _snapshot(db, owner["id"])
            assert after_direct["assets"] == 2
            assert after_direct["tracks"] == 2
        finally:
            await cleanup_test_data(
                db, profiles=[owner], canonical_ids=SONG_CANONICALS
            )

    db_run(scenario)


def test_a_retried_item_reuses_the_same_asset_row(
    db_run, database_url, media_storage
):
    """A retry must re-claim one ``media_assets`` row, not insert a second.

    The unit suite asserts this against a dict fake that caches one row per
    canonical id and so cannot return a second row whatever the worker does.
    Here the claim/wait SQL in ``assets.claim_asset`` decides it: the first
    attempt fails and marks the asset row ``failed``; the retry must lock that
    same ``(canonical_id, options_hash)`` row and re-claim it in place.
    """
    retry_canonical = SONG_CANONICALS[0]
    retry_url = ENTRIES[0]["source_url"]

    async def scenario(db):
        owner = await create_profile(db)
        settings = _settings(database_url, media_storage)
        ytdlp = _fake_ytdlp(fail_first=(retry_url,))
        try:
            job = await _run_playlist_download(
                db, media_storage, settings, owner["id"], ytdlp=ytdlp
            )
            assert job["status"] == "ready", job["error"]
            assert job["error"] == ""

            # The first attempt failed and was retried, really.
            assert ytdlp.download_video.calls.count(retry_url) == 2

            # One row per track under the real cache key; the retried track
            # gained no second row, under that key or under a derived one.
            rows = await db.fetch(
                f"select id, canonical_id, options_hash, status, attempts "
                f"from {db.schema_sql}.media_assets "
                "where canonical_id = any($1::text[])",
                SONG_CANONICALS,
            )
            assert sorted(row["canonical_id"] for row in rows) == sorted(
                SONG_CANONICALS
            )
            retried = [
                row for row in rows if row["canonical_id"] == retry_canonical
            ]
            assert len(retried) == 1
            assert retried[0]["status"] == "ready"
            # Re-claimed in place: the same row counted the second attempt.
            assert retried[0]["attempts"] == 2
            assert retried[0]["options_hash"] == options_hash(
                FORMAT, False, {"kind": "video"}
            )

            # And the item links that one asset, as a single ready job row.
            items = await db.fetch(
                f"select status, asset_id, job_id from {db.schema_sql}"
                ".playlist_items where canonical_id = $1",
                retry_canonical,
            )
            assert len(items) == 1
            assert items[0]["status"] == "ready"
            assert str(items[0]["asset_id"]) == str(retried[0]["id"])
            item_jobs = await db.fetch(
                f"select status, asset_id from {db.schema_sql}.download_jobs "
                "where user_id = $1 and kind = 'playlist_item' "
                "and source_url = $2",
                owner["id"],
                retry_url,
            )
            assert [item_job["status"] for item_job in item_jobs] == ["ready"]
            assert str(item_jobs[0]["asset_id"]) == str(retried[0]["id"])
        finally:
            await cleanup_test_data(
                db, profiles=[owner], canonical_ids=SONG_CANONICALS
            )
            # A regression that derives a new key leaves a stray row behind;
            # drop anything left under this file's canonical prefix.
            await db.execute(
                f"delete from {db.schema_sql}.media_assets "
                "where canonical_id like 'youtube:dedupe-%'"
            )

    db_run(scenario)
