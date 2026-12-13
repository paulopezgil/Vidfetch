"""Worker playlist pipeline: success, partial failure, cancellation, dedupe."""
from __future__ import annotations

import asyncio
import threading
import time
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from backend.app.services import assets as assets_service
from backend.app.services import worker as worker_module
from backend.app.services import ytdlp as ytdlp_service
from backend.app.services.options import options_hash
from backend.app.services.storage import Storage
from backend.app.services.worker import Worker
from backend.tests.v2.fakes import (
    asset_row,
    job_row,
    make_settings,
    playlist_item_row,
    playlist_row,
)

USER_ID = uuid4()
PLAYLIST_ID = uuid4()
PLAYLIST_HASH = "p" * 64


def run(coro):
    return asyncio.run(coro)


class RecordingJobs:
    def __init__(self, rows=None):
        self.rows = {str(row["id"]): dict(row) for row in (rows or [])}
        self.updates: list[tuple[str, dict]] = []
        self.item_jobs: list[dict] = []
        self.record_calls: list[dict] = []

    async def recover_stale_jobs(self, db, lease_seconds):
        return 0

    async def claim_next_job(self, db):
        return None

    async def get_job(self, db, job_id, user_id=None):
        return self.rows.get(str(job_id))

    async def update_job(self, db, job_id, **fields):
        key = str(job_id)
        self.updates.append((key, dict(fields)))
        self.rows.setdefault(key, job_row(job_id=key)).update(fields)
        return self.rows[key]

    async def record_playlist_item_job(self, db, **kwargs):
        self.record_calls.append(dict(kwargs))
        existing = kwargs.get("job_id")
        key = str(existing) if existing is not None else None
        row = self.rows.get(key) if key is not None else None
        if row is None or row.get("kind") != "playlist_item":
            row = job_row(
                user_id=kwargs["user_id"],
                kind="playlist_item",
                playlist_id=kwargs["playlist_id"],
                status=kwargs["status"],
            )
            self.rows[str(row["id"])] = row
        row.update(
            {
                "kind": "playlist_item",
                "playlist_id": kwargs["playlist_id"],
                "source_url": kwargs["source_url"],
                "title": kwargs["title"],
                "options_hash": kwargs["options_hash"],
                "format_selector": kwargs["format_selector"],
                "status": kwargs["status"],
                "progress": 100 if kwargs["status"] == "ready" else 0,
                "asset_id": kwargs.get("asset_id"),
                "error": kwargs.get("error") or "",
                "artist": kwargs.get("artist") or "",
                "album": kwargs.get("album") or "",
                "item_index": kwargs.get("item_index") or 0,
                "item_count": kwargs.get("item_count") or 0,
            }
        )
        self.item_jobs.append(dict(row))
        return dict(row)

    async def mark_ready(self, db, job_id, *, asset_id=None):
        fields = {"status": "ready", "progress": 100, "error": ""}
        if asset_id is not None:
            fields["asset_id"] = asset_id
        return await self.update_job(db, job_id, **fields)

    async def mark_failed(self, db, job_id, message):
        return await self.update_job(
            db, job_id, status="failed", error=message
        )

    async def mark_cancelled(self, db, job_id):
        return await self.update_job(
            db, job_id, status="cancelled", cancel_requested=True
        )


class RecordingPlaylists:
    def __init__(self, entries):
        self.playlist = playlist_row(
            playlist_id=PLAYLIST_ID,
            user_id=USER_ID,
            canonical_id="youtube:PL1",
            title="List",
            item_count=len(entries),
            options_hash=PLAYLIST_HASH,
            status="pending",
        )
        self.items = []
        for position, entry in enumerate(entries, start=1):
            self.items.append(
                playlist_item_row(
                    playlist_id=PLAYLIST_ID,
                    position=position,
                    canonical_id=entry["canonical_id"],
                    source_url=entry["source_url"],
                    title=entry["title"],
                    channel=entry.get("channel") or "",
                    duration_seconds=entry.get("duration_seconds"),
                )
            )
        self.upsert_kwargs = None
        self.status_updates: list[dict] = []
        self.item_updates: list[tuple[int, dict]] = []

    async def upsert_playlist(self, db, **kwargs):
        self.upsert_kwargs = dict(kwargs)
        self.playlist.update(
            {
                "source_url": kwargs["source_url"],
                "title": kwargs["title"],
                "channel": kwargs["channel"],
                "item_count": kwargs["item_count"],
                "options_hash": kwargs["options_hash"],
                "format_selector": kwargs["format_selector"],
            }
        )
        return dict(self.playlist)

    async def update_playlist(self, db, playlist_id, **fields):
        self.status_updates.append(dict(fields))
        self.playlist.update(fields)
        return dict(self.playlist)

    async def replace_items(self, db, playlist_id, entries):
        return [dict(item) for item in self.items]

    async def update_item(self, db, playlist_id, position, **fields):
        self.item_updates.append((position, dict(fields)))
        for item in self.items:
            if item["position"] == position:
                item.update(fields)
                return dict(item)
        return None

    async def list_items(self, db, playlist_id):
        return [dict(item) for item in self.items]


class PlaylistAssets:
    def __init__(
        self,
        *,
        ready_canonicals=(),
        waiting_canonicals=(),
        sibling_ready_after_polls=None,
    ):
        self.ready_canonicals = set(ready_canonicals)
        # Canonicals another job is already fetching: ``claim_asset`` returns
        # ``wait=True`` for them, and ``get_asset`` reports the sibling's row.
        # ``sibling_ready_after_polls`` is how many polls the sibling needs
        # before it turns ready (``None``: it never does).
        self.waiting_canonicals = set(waiting_canonicals)
        self.sibling_ready_after_polls = sibling_ready_after_polls
        self.sibling_assets = {
            canonical: asset_row(
                asset_id=uuid4(),
                canonical_id=canonical,
                status="processing",
                attempts=1,
            )
            for canonical in self.waiting_canonicals
        }
        self.waits = 0
        self.sibling_polls = 0
        self.ready_assets = {
            canonical: asset_row(
                asset_id=uuid4(),
                canonical_id=canonical,
                status="ready",
                file_path=f"assets/{uuid4()}/ready.mp4",
                file_size_bytes=1,
            )
            for canonical in self.ready_canonicals
        }
        self.assets: dict[str, dict] = {}
        self.claim_kwargs: list[dict] = []
        self.ready: list[tuple[str, dict]] = []
        self.failed: list[tuple[str, str]] = []
        self.renewals = 0

    async def claim_asset(self, db, storage, **kwargs):
        self.claim_kwargs.append(dict(kwargs))
        canonical = kwargs["canonical_id"]
        if canonical in self.ready_canonicals:
            return assets_service.AssetClaim(
                asset=self.ready_assets[canonical], cache_hit=True
            )
        sibling = self.sibling_assets.get(canonical)
        if sibling is not None:
            # Another job holds the lease on this asset: report a wait, never
            # a claim, so the item polls instead of downloading a duplicate.
            self.waits += 1
            return assets_service.AssetClaim(asset=dict(sibling), wait=True)
        asset = self.assets.get(canonical)
        if asset is None:
            asset = asset_row(
                asset_id=uuid4(),
                canonical_id=canonical,
                extractor_key=kwargs["extractor_key"],
                title=kwargs["title"],
                options_hash=kwargs["options_hash"],
                status="processing",
            )
            self.assets[canonical] = asset
        return assets_service.AssetClaim(asset=asset, claimed=True)

    async def mark_ready(self, db, asset_id, **fields):
        self.ready.append((str(asset_id), dict(fields)))

    async def mark_failed(self, db, asset_id, message):
        self.failed.append((str(asset_id), message))

    async def get_asset(self, db, asset_id):
        for asset in self.sibling_assets.values():
            if str(asset["id"]) != str(asset_id):
                continue
            self.sibling_polls += 1
            if (
                self.sibling_ready_after_polls is not None
                and self.sibling_polls >= self.sibling_ready_after_polls
            ):
                asset["status"] = "ready"
                asset["file_path"] = f"assets/{uuid4()}/sibling.mp4"
                asset["file_size_bytes"] = 1
            return dict(asset)
        for asset in self.assets.values():
            if str(asset["id"]) == str(asset_id):
                return asset
        for asset in self.ready_assets.values():
            if str(asset["id"]) == str(asset_id):
                return asset
        return None

    async def renew_lease(self, db, asset_id, lease_seconds):
        self.renewals += 1

    @staticmethod
    def canonical_id(extractor_key, media_id):
        return assets_service.canonical_id(extractor_key, media_id)


def playlist_info(entries, *, thumbnail=None):
    return {
        "type": "playlist",
        "id": "PL1",
        "title": "List",
        "canonical_id": "youtube:PL1",
        "extractor_key": "youtube",
        "channel": "Channel",
        "thumbnail": thumbnail,
        "entries": [
            {
                "id": entry["canonical_id"].split(":", 1)[1],
                "title": entry["title"],
                "url": entry["source_url"],
                "canonical_id": entry["canonical_id"],
                "channel": entry.get("channel") or "",
                "duration": entry.get("duration_seconds"),
                "thumbnail": entry.get("thumbnail"),
                **{
                    key: entry[key]
                    for key in ("track", "artist", "album")
                    if entry.get(key)
                },
            }
            for entry in entries
        ],
        "item_count": len(entries),
        "truncated": False,
    }


def loose_playlist_info(entries):
    """Like :func:`playlist_info` but tolerates entries without a canonical id.

    Flat extraction can return an entry with no id and no URL at all; the
    worker then has to resolve (or reject) that item on its own.
    """
    info = {
        "type": "playlist",
        "id": "PL1",
        "title": "List",
        "canonical_id": "youtube:PL1",
        "extractor_key": "youtube",
        "channel": "Channel",
        "thumbnail": None,
        "item_count": len(entries),
        "truncated": False,
    }
    info["entries"] = [
        {
            "id": (
                entry["canonical_id"].split(":", 1)[-1]
                if entry["canonical_id"]
                else ""
            ),
            "title": entry["title"],
            "url": entry["source_url"],
            "canonical_id": entry["canonical_id"],
            "channel": entry.get("channel") or "",
            "duration": entry.get("duration_seconds"),
            "thumbnail": entry.get("thumbnail"),
        }
        for entry in entries
    ]
    return info


def _fake_ytdlp(*, info, download, thumbnail=None):
    return SimpleNamespace(
        get_info=info,
        download_video=download,
        download_thumbnail=thumbnail
        or (lambda url, dest, settings: False),
        parse_intent=ytdlp_service.parse_intent,
        redact_sensitive=ytdlp_service.redact_sensitive,
        DownloadError=ytdlp_service.DownloadError,
        DownloadCancelled=ytdlp_service.DownloadCancelled,
    )


def _writing_download(fail_urls=(), cancel_event=None, before=None):
    calls: list[str] = []

    def download(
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
        if before is not None:
            before(url)
        if cancel_event is not None and url.endswith("/v2"):
            cancel_event.set()
            raise ytdlp_service.DownloadCancelled()
        if any(url.endswith(suffix) for suffix in fail_urls):
            raise ytdlp_service.DownloadError(
                "Network error while contacting the site."
            )
        path = Path(workdir) / "video.mp4"
        path.write_bytes(f"bytes:{url}".encode("utf-8"))
        return {
            "id": url.rsplit("/", 1)[-1],
            "title": f"Video {url.rsplit('/', 1)[-1]}",
            "filepath": str(path),
            "thumbnail": None,
            "ext": "mp4",
            "canonical_id": "",
            "extractor_key": "youtube",
        }

    download.calls = calls
    return download


def _worker(tmp_path, jobs, playlists, assets, ytdlp, *, wait_timeout=2, **kwargs):
    settings = make_settings(tmp_path)
    storage = Storage(settings.download_dir)
    storage.ensure_directories()
    return Worker(
        settings,
        db=None,
        storage=storage,
        ytdlp=ytdlp,
        jobs=jobs,
        assets=assets,
        playlists=playlists,
        poll_interval=0.01,
        progress_interval=0.01,
        lease_renew_seconds=30,
        wait_timeout=wait_timeout,
        **kwargs,
    )


def _entries(count, *, channels=None):
    channels = channels or {}
    return [
        {
            "canonical_id": f"youtube:vid{position}",
            "source_url": f"https://example.test/v{position}",
            "title": f"Clip {position}",
            "channel": channels.get(position, ""),
            "duration_seconds": 10,
        }
        for position in range(1, count + 1)
    ]


def _playlist_job():
    return job_row(
        user_id=USER_ID,
        kind="playlist",
        source_url="https://example.test/list",
        options_hash=PLAYLIST_HASH,
        format_selector="720p",
        status="resolving",
    )


def test_playlist_success_downloads_every_item_and_links_assets(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert playlists.upsert_kwargs["user_id"] == USER_ID
    assert playlists.upsert_kwargs["canonical_id"] == "youtube:PL1"
    assert playlists.upsert_kwargs["item_count"] == 2
    assert playlists.upsert_kwargs["options_hash"] == PLAYLIST_HASH
    assert playlists.playlist["status"] == "ready"

    assert [item["status"] for item in playlists.items] == ["ready", "ready"]
    assert all(item["asset_id"] for item in playlists.items)
    assert assets.failed == []
    assert len(assets.ready) == 2
    for _, fields in assets.ready:
        path = worker.storage.validate_relative_path(fields["file_path"])
        assert path.is_file()

    # Each successful item is recorded immediately as a terminal job and the
    # playlist item links to it.
    assert [job["status"] for job in jobs.item_jobs] == ["ready", "ready"]
    assert [job["kind"] for job in jobs.item_jobs] == [
        "playlist_item",
        "playlist_item",
    ]
    assert [job["item_index"] for job in jobs.item_jobs] == [1, 2]
    assert [job["item_count"] for job in jobs.item_jobs] == [2, 2]
    assert all(job["asset_id"] for job in jobs.item_jobs)
    assert [job["artist"] for job in jobs.item_jobs] == ["Channel", "Channel"]
    assert [job["album"] for job in jobs.item_jobs] == ["List", "List"]
    assert [item["job_id"] for item in playlists.items] == [
        job["id"] for job in jobs.item_jobs
    ]

    assert ytdlp.download_video.calls == [
        "https://example.test/v1",
        "https://example.test/v2",
    ]
    expected_hash = options_hash("720p", False, {"kind": "video"})
    assert [
        kwargs["options_hash"] for kwargs in assets.claim_kwargs
    ] == [expected_hash, expected_hash]

    row = jobs.rows[str(job["id"])]
    assert row["status"] == "ready"
    assert row["progress"] == 100
    assert row["item_index"] == 2
    assert row["item_count"] == 2
    assert row["error"] == ""
    assert row["playlist_id"] == PLAYLIST_ID


def test_playlist_partial_failure_marks_item_failed_and_job_ready(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(fail_urls=("/v2",)),
    )
    worker = _worker(
        tmp_path, jobs, playlists, assets, ytdlp, item_retry_backoff=0.001
    )

    run(worker.process_job(job))

    assert playlists.playlist["status"] == "partial"
    assert [item["status"] for item in playlists.items] == ["ready", "failed"]
    assert playlists.items[1]["error"] == (
        "Network error while contacting the site."
    )
    assert len(assets.ready) == 1
    # Every attempt re-claims the same shared asset row, so the failures all
    # land on one asset instead of a fresh row per retry.
    assert {asset_id for asset_id, _ in assets.failed} == {
        str(assets.assets["youtube:vid2"]["id"])
    }

    # One ready and one failed item job; the failed job carries the safe error
    # and never an asset.
    assert [job["status"] for job in jobs.item_jobs] == ["ready", "failed"]
    ready_job, failed_job = jobs.item_jobs
    assert ready_job["asset_id"] is not None
    assert failed_job["asset_id"] is None
    assert failed_job["error"] == "Network error while contacting the site."
    assert failed_job["artist"] == "Channel"
    assert failed_job["album"] == "List"
    assert [item["job_id"] for item in playlists.items] == [
        ready_job["id"],
        failed_job["id"],
    ]

    row = jobs.rows[str(job["id"])]
    assert row["status"] == "ready"
    assert row["progress"] == 100
    assert row["error"] == (
        "1 of 2 items failed. Network error while contacting the site."
    )
    assert row["item_index"] == 2


def test_ready_item_job_is_recorded_before_the_next_item_starts(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()

    def assert_first_item_recorded(url):
        if not url.endswith("/v2"):
            return
        # The first item's terminal job must already be observable while the
        # second item is still being downloaded.
        assert len(jobs.item_jobs) == 1
        assert jobs.item_jobs[0]["status"] == "ready"
        assert jobs.item_jobs[0]["item_index"] == 1
        assert playlists.items[0]["status"] == "ready"

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(before=assert_first_item_recorded),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert [job["status"] for job in jobs.item_jobs] == ["ready", "ready"]


def test_playlist_item_jobs_use_each_entry_channel_as_artist(tmp_path):
    entries = _entries(2, channels={1: "First artist", 2: "Second artist"})
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert [job["artist"] for job in jobs.item_jobs] == [
        "First artist",
        "Second artist",
    ]
    assert [job["album"] for job in jobs.item_jobs] == ["List", "List"]


def test_playlist_ready_item_uses_download_music_metadata(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()

    def download(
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
        position = url.rsplit("/v", 1)[-1]
        path = Path(workdir) / "video.mp4"
        path.write_bytes(b"music-bytes")
        return {
            "id": f"vid{position}",
            "title": f"Song {position}",
            "artist": "Band",
            # The first item has no album tag; the playlist name is the
            # fallback. The second item keeps its real album.
            "album": "Record" if position == "2" else "",
            "filepath": str(path),
            "thumbnail": None,
            "ext": "mp4",
            "canonical_id": f"youtube:vid{position}",
            "extractor_key": "youtube",
        }

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=download,
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert [job["status"] for job in jobs.item_jobs] == ["ready", "ready"]
    assert [job["title"] for job in jobs.item_jobs] == ["Song 1", "Song 2"]
    assert [job["artist"] for job in jobs.item_jobs] == ["Band", "Band"]
    assert [job["album"] for job in jobs.item_jobs] == ["List", "Record"]


def test_playlist_cache_hit_prefers_flat_music_metadata(tmp_path):
    entries = _entries(1)
    entries[0].update(
        {
            "track": "Flat Song",
            "artist": "Flat Artist - Topic",
            "album": "Flat Record",
        }
    )
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets(ready_canonicals={"youtube:vid1"})
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert ytdlp.download_video.calls == []
    assert len(jobs.item_jobs) == 1
    item_job = jobs.item_jobs[0]
    assert item_job["title"] == "Flat Song"
    assert item_job["artist"] == "Flat Artist"
    assert item_job["album"] == "Flat Record"


def test_playlist_rerun_updates_the_linked_item_job(tmp_path):
    """A re-run reuses the item job recorded by the previous run.

    ``replace_items`` keeps ``playlist_items.job_id`` pointing at the job that
    recorded the item last time. The worker must pass that id through, so the
    existing row is updated instead of a duplicate job being inserted.
    """
    entries = _entries(1)
    job = _playlist_job()
    previous_item_job = job_row(
        user_id=USER_ID,
        kind="playlist_item",
        playlist_id=PLAYLIST_ID,
        status="ready",
        title="Clip 1 (previous run)",
    )
    jobs = RecordingJobs([job, previous_item_job])
    playlists = RecordingPlaylists(entries)
    # What replace_items returns for an item whose canonical id is unchanged.
    playlists.items[0]["job_id"] = previous_item_job["id"]
    assets = PlaylistAssets(ready_canonicals={"youtube:vid1"})
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    # The ready outcome was recorded against the preserved job id.
    assert [call.get("job_id") for call in jobs.record_calls] == [
        previous_item_job["id"]
    ]
    assert jobs.record_calls[0]["status"] == "ready"
    assert playlists.items[0]["job_id"] == previous_item_job["id"]

    # No duplicate row was inserted: one playlist_item job exists, and it is
    # the previous run's row, now finished again with the new asset.
    item_jobs = [
        row for row in jobs.rows.values() if row["kind"] == "playlist_item"
    ]
    assert [row["id"] for row in item_jobs] == [previous_item_job["id"]]
    assert item_jobs[0]["status"] == "ready"
    assert item_jobs[0]["title"] == "Clip 1"
    assert item_jobs[0]["artist"] == "Channel"
    assert item_jobs[0]["album"] == "List"


def test_playlist_cancellation_keeps_completed_assets_and_stops(tmp_path):
    entries = _entries(3)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    cancel_event = threading.Event()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(cancel_event=cancel_event),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job, cancel=cancel_event))

    assert playlists.playlist["status"] == "cancelled"
    assert [item["status"] for item in playlists.items] == [
        "ready",
        "cancelled",
        "cancelled",
    ]
    assert len(assets.ready) == 1
    path = worker.storage.validate_relative_path(
        assets.ready[0][1]["file_path"]
    )
    assert path.is_file()

    # Only the completed item produced a job; cancelled items never do.
    assert [job["status"] for job in jobs.item_jobs] == ["ready"]
    assert [item["job_id"] for item in playlists.items] == [
        jobs.item_jobs[0]["id"],
        None,
        None,
    ]

    row = jobs.rows[str(job["id"])]
    assert row["status"] == "cancelled"
    assert row["cancel_requested"] is True


def test_playlist_reuses_video_cache_hit_for_one_item(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets(ready_canonicals={"youtube:vid2"})
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert ytdlp.download_video.calls == ["https://example.test/v1"]
    assert len(assets.ready) == 1
    assert playlists.items[1]["status"] == "ready"
    assert playlists.items[1]["asset_id"] == assets.ready_assets[
        "youtube:vid2"
    ]["id"]
    assert [item["status"] for item in playlists.items] == ["ready", "ready"]
    assert jobs.rows[str(job["id"])]["status"] == "ready"
    assert [item["status"] for item in jobs.item_jobs] == ["ready", "ready"]
    assert jobs.item_jobs[1]["asset_id"] == assets.ready_assets[
        "youtube:vid2"
    ]["id"]


def test_playlist_all_items_failing_marks_job_failed(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(fail_urls=("/v1", "/v2")),
    )
    worker = _worker(
        tmp_path, jobs, playlists, assets, ytdlp, item_retry_backoff=0.001
    )

    run(worker.process_job(job))

    assert playlists.playlist["status"] == "failed"
    assert jobs.rows[str(job["id"])]["status"] == "failed"
    assert "2 of 2 items failed." in jobs.rows[str(job["id"])]["error"]
    assert all(item["status"] == "failed" for item in playlists.items)
    assert [job["status"] for job in jobs.item_jobs] == ["failed", "failed"]
    assert all(job["asset_id"] is None for job in jobs.item_jobs)
    assert all(job["error"] for job in jobs.item_jobs)


def test_playlist_item_thumbnail_from_flat_entry_is_stored(tmp_path):
    entries = [
        {
            "canonical_id": "youtube:vid1",
            "source_url": "https://example.test/v1",
            "title": "Clip 1",
            "duration_seconds": 10,
            "thumbnail": "https://img.example.test/item.jpg",
        }
    ]
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()

    def thumbnail(url, dest, settings):
        destination = Path(dest)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(b"item-thumb")
        return True

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=_writing_download(),
        thumbnail=thumbnail,
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    asset_id, fields = assets.ready[0]
    assert fields["thumbnail_path"] == f"thumbnails/{asset_id}.jpg"
    path = worker.storage.validate_relative_path(fields["thumbnail_path"])
    assert path.read_bytes() == b"item-thumb"


def test_playlist_cover_is_downloaded_and_recorded(tmp_path):
    entries = _entries(1)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    written: list[Path] = []

    def thumbnail(url, dest, settings):
        destination = Path(dest)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(b"cover")
        written.append(destination)
        return True

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(
            entries, thumbnail="https://img.example.test/cover.jpg"
        ),
        download=_writing_download(),
        thumbnail=thumbnail,
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    relative = f"playlists/{PLAYLIST_ID}.jpg"
    assert playlists.playlist["thumbnail_path"] == relative
    path = worker.storage.validate_relative_path(relative)
    assert path.read_bytes() == b"cover"
    assert written == [path]


def test_playlist_url_resolving_to_video_fails_without_items(tmp_path):
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists([])
    assets = PlaylistAssets()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: {
            "type": "video",
            "id": "vid1",
            "title": "Not a playlist",
        },
        download=_writing_download(),
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert jobs.rows[str(job["id"])]["status"] == "failed"
    assert jobs.rows[str(job["id"])]["error"] == "This URL is not a playlist."
    assert playlists.upsert_kwargs is None
    assert assets.claim_kwargs == []


def _attempts(playlists, position):
    """How many times the worker started an attempt at ``position``."""
    return sum(
        1
        for started, fields in playlists.item_updates
        if started == position and fields.get("status") == "downloading"
    )


def _flaky_download(*, fail_attempts, failing_suffix="/v1"):
    """Download that fails with a transient error for the first N calls."""
    calls: list[str] = []

    def download(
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
        attempts = sum(1 for call in calls if call.endswith(failing_suffix))
        if url.endswith(failing_suffix) and attempts <= fail_attempts:
            raise ytdlp_service.DownloadError(
                "Network error while contacting the site."
            )
        path = Path(workdir) / "video.mp4"
        path.write_bytes(f"bytes:{url}".encode("utf-8"))
        return {
            "id": url.rsplit("/", 1)[-1],
            "title": f"Video {url.rsplit('/', 1)[-1]}",
            "filepath": str(path),
            "thumbnail": None,
            "ext": "mp4",
            "canonical_id": "",
            "extractor_key": "youtube",
        }

    download.calls = calls
    return download


def test_transient_item_failure_is_retried_until_it_succeeds(tmp_path):
    """A transient download error must not surface as a failed item."""
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    download = _flaky_download(fail_attempts=2, failing_suffix="/v1")
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=download,
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert download.calls.count("https://example.test/v1") == 3
    assert _attempts(playlists, 1) == 3
    assert [item["status"] for item in playlists.items] == ["ready", "ready"]
    assert playlists.items[0]["error"] == ""
    assert playlists.playlist["status"] == "ready"
    assert jobs.rows[str(job["id"])]["status"] == "ready"
    assert jobs.rows[str(job["id"])]["error"] == ""

    # Each item produced exactly one terminal job, however many attempts it took.
    assert [job["status"] for job in jobs.item_jobs] == ["ready", "ready"]
    assert [job["item_index"] for job in jobs.item_jobs] == [1, 2]

    # A retry re-claims the same shared asset row instead of making a new one.
    assert {asset_id for asset_id, _ in assets.failed} == {
        str(assets.assets["youtube:vid1"]["id"])
    }


def test_item_is_retried_five_times_then_recorded_once_as_failed(tmp_path):
    """The retry budget is 5 attempts, and attempts are not list entries."""
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    download = _writing_download(fail_urls=("/v2",))
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries),
        download=download,
    )
    worker = _worker(
        tmp_path, jobs, playlists, assets, ytdlp, item_retry_backoff=0.001
    )

    run(worker.process_job(job))

    assert download.calls.count("https://example.test/v2") == 5
    assert _attempts(playlists, 2) == 5

    # One row per item, whatever the number of attempts.
    assert len(jobs.item_jobs) == 2
    assert [job["status"] for job in jobs.item_jobs] == ["ready", "failed"]
    assert jobs.item_jobs[1]["error"] == (
        "Network error while contacting the site."
    )
    assert playlists.items[1]["status"] == "failed"
    assert playlists.items[1]["error"] == (
        "Network error while contacting the site."
    )

    # The run still finished, and the summary counts items, not attempts.
    row = jobs.rows[str(job["id"])]
    assert row["status"] == "ready"
    assert row["error"] == (
        "1 of 2 items failed. Network error while contacting the site."
    )
    assert playlists.playlist["status"] == "partial"


def test_item_without_a_source_url_fails_on_the_first_attempt(tmp_path):
    entries = [
        {
            "canonical_id": "",
            "source_url": "",
            "title": "Clip 1",
            "duration_seconds": 10,
        }
    ]
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    download = _writing_download()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: loose_playlist_info(entries),
        download=download,
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert download.calls == []
    assert _attempts(playlists, 1) == 1
    assert playlists.items[0]["status"] == "failed"
    assert playlists.items[0]["error"] == (
        "This playlist item has no source URL."
    )
    assert [job["status"] for job in jobs.item_jobs] == ["failed"]
    assert jobs.item_jobs[0]["error"] == (
        "This playlist item has no source URL."
    )


def test_item_that_is_not_a_video_fails_on_the_first_attempt(tmp_path):
    entries = [
        {
            "canonical_id": "",
            "source_url": "https://example.test/list-2",
            "title": "Nested list",
            "duration_seconds": None,
        }
    ]
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    item_info_calls: list[str] = []

    def info(url, settings):
        if url.endswith("/list"):
            return loose_playlist_info(entries)
        item_info_calls.append(url)
        return {"type": "playlist", "id": "PL2", "title": "Nested"}

    ytdlp = _fake_ytdlp(info=info, download=_writing_download())
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert item_info_calls == ["https://example.test/list-2"]
    assert _attempts(playlists, 1) == 1
    assert playlists.items[0]["status"] == "failed"
    assert playlists.items[0]["error"] == "This playlist item is not a video."
    assert [job["status"] for job in jobs.item_jobs] == ["failed"]


def test_item_without_a_stable_identity_fails_on_the_first_attempt(tmp_path):
    entries = [
        {
            "canonical_id": "",
            "source_url": "https://example.test/v1",
            "title": "Clip 1",
            "duration_seconds": 10,
        }
    ]
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()

    def info(url, settings):
        if url.endswith("/list"):
            return loose_playlist_info(entries)
        return {"type": "video", "id": "", "extractor_key": "", "title": "x"}

    ytdlp = _fake_ytdlp(info=info, download=_writing_download())
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    assert assets.claim_kwargs == []
    assert _attempts(playlists, 1) == 1
    assert playlists.items[0]["status"] == "failed"
    assert playlists.items[0]["error"] == (
        "Could not determine a stable identity for this video."
    )
    assert [job["status"] for job in jobs.item_jobs] == ["failed"]


def test_cancelled_item_is_never_retried(tmp_path):
    entries = _entries(2)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    cancel_event = threading.Event()
    calls: list[str] = []

    def download(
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
        cancel_event.set()
        raise ytdlp_service.DownloadCancelled()

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries), download=download
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job, cancel=cancel_event))

    assert calls == ["https://example.test/v1"]
    assert _attempts(playlists, 1) == 1
    assert [item["status"] for item in playlists.items] == [
        "cancelled",
        "cancelled",
    ]
    assert playlists.playlist["status"] == "cancelled"
    assert jobs.rows[str(job["id"])]["status"] == "cancelled"
    assert jobs.item_jobs == []


def test_cancel_requested_between_attempts_stops_the_retries(tmp_path):
    entries = _entries(1)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    cancel_event = threading.Event()
    calls: list[str] = []

    def download(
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
        cancel_event.set()
        raise ytdlp_service.DownloadError(
            "Network error while contacting the site."
        )

    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries), download=download
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job, cancel=cancel_event))

    assert calls == ["https://example.test/v1"]
    assert _attempts(playlists, 1) == 1
    assert playlists.items[0]["status"] == "cancelled"
    assert jobs.rows[str(job["id"])]["status"] == "cancelled"
    assert jobs.item_jobs == []


def test_item_takes_the_ready_asset_when_another_job_is_fetching_it(tmp_path):
    """A ``claim.wait`` claim means poll the sibling, then link its asset."""
    entries = _entries(1)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets(
        waiting_canonicals={"youtube:vid1"}, sibling_ready_after_polls=3
    )
    download = _writing_download()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries), download=download
    )
    worker = _worker(tmp_path, jobs, playlists, assets, ytdlp)

    run(worker.process_job(job))

    sibling = assets.sibling_assets["youtube:vid1"]
    # The item never downloaded a duplicate: it waited for the other job.
    assert assets.waits == 1
    assert download.calls == []
    assert str(playlists.items[0]["asset_id"]) == str(sibling["id"])
    assert playlists.items[0]["status"] == "ready"
    assert [item_job["status"] for item_job in jobs.item_jobs] == ["ready"]
    assert str(jobs.item_jobs[0]["asset_id"]) == str(sibling["id"])
    assert playlists.playlist["status"] == "ready"
    assert jobs.rows[str(job["id"])]["status"] == "ready"


def test_waiting_for_a_sibling_asset_that_never_readies_is_not_retried(
    tmp_path,
):
    """One wait, not one per attempt.

    ``_await_asset`` blocks for the whole ``wait_timeout``. A wait that times
    out is a sibling job that never finished, not a transient network error:
    retrying it would re-enter the same wait on the same in-flight asset and
    multiply the time one item can hold a worker slot by the attempt budget.
    """
    entries = _entries(1)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets(waiting_canonicals={"youtube:vid1"})
    download = _writing_download()
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries), download=download
    )
    worker = _worker(
        tmp_path, jobs, playlists, assets, ytdlp, wait_timeout=1
    )

    started = time.monotonic()
    run(worker.process_job(job))
    elapsed = time.monotonic() - started

    # One claim, one wait: 5 attempts would claim and wait five times.
    assert assets.waits == 1
    assert len(assets.claim_kwargs) == 1
    assert _attempts(playlists, 1) == 1
    assert download.calls == []
    assert playlists.items[0]["status"] == "failed"
    assert playlists.items[0]["error"] == (
        "Timed out waiting for an existing download of this video."
    )
    assert [item_job["status"] for item_job in jobs.item_jobs] == ["failed"]
    assert jobs.item_jobs[0]["error"] == (
        "Timed out waiting for an existing download of this video."
    )
    # ~1 s (one wait_timeout), not ~5 s (one per attempt).
    assert elapsed < 3.0


def test_cancel_during_the_retry_sleep_stops_the_item_promptly(
    tmp_path, monkeypatch
):
    """The backoff sleep must wake on cancel instead of running to completion."""
    monkeypatch.setattr(worker_module, "PLAYLIST_ITEM_MAX_BACKOFF", 30.0)
    entries = _entries(1)
    job = _playlist_job()
    jobs = RecordingJobs([job])
    playlists = RecordingPlaylists(entries)
    assets = PlaylistAssets()
    cancel_event = threading.Event()
    timers: list[threading.Timer] = []

    def arm_cancel_during_the_sleep(url):
        # The download returns first, so the event is set while the worker is
        # inside ``_sleep_unless_cancelled``; only that sleep can notice it
        # before the next loop-top check.
        timer = threading.Timer(0.05, cancel_event.set)
        timer.start()
        timers.append(timer)

    download = _writing_download(
        fail_urls=("/v1",), before=arm_cancel_during_the_sleep
    )
    ytdlp = _fake_ytdlp(
        info=lambda url, settings: playlist_info(entries), download=download
    )
    worker = _worker(
        tmp_path,
        jobs,
        playlists,
        assets,
        ytdlp,
        item_retry_backoff=30.0,
    )

    started = time.monotonic()
    try:
        run(worker.process_job(job, cancel=cancel_event))
        elapsed = time.monotonic() - started
    finally:
        for timer in timers:
            timer.cancel()

    assert download.calls == ["https://example.test/v1"]
    assert _attempts(playlists, 1) == 1
    assert playlists.items[0]["status"] == "cancelled"
    assert playlists.playlist["status"] == "cancelled"
    assert jobs.rows[str(job["id"])]["status"] == "cancelled"
    assert jobs.item_jobs == []
    # A plain ``asyncio.sleep`` would run the full 30 s backoff before the
    # loop-top check saw the cancel.
    assert elapsed < 5.0
