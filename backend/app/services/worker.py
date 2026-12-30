"""Background download worker for the v2 video pipeline.

One ``Worker`` runs per backend process. It claims queued jobs with
``FOR UPDATE SKIP LOCKED``, resolves metadata, claims the shared media asset,
and downloads at most ``MAX_CONCURRENT_DOWNLOADS`` files at once. yt-dlp runs in
a thread (``asyncio.to_thread``) while database writes stay on the event loop.

Progress is kept in a lock-protected state object (yt-dlp calls the hook from a
worker thread) and flushed to the database at most once per second. Cancellation
uses a ``threading.Event`` so the yt-dlp progress hook aborts promptly from the
worker thread.
"""
from __future__ import annotations

import asyncio
import logging
import shutil
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..core.config import Settings
from ..core.db import Database
from . import assets as assets_service
from . import jobs as jobs_service
from . import playlists as playlists_service
from . import ytdlp as ytdlp_service
from .options import options_hash
from .storage import Storage, StorageError

logger = logging.getLogger("vidfetch.worker")

TERMINAL_JOB_STATUSES = frozenset({"ready", "failed", "cancelled"})
DEFAULT_POLL_INTERVAL = 0.5
DEFAULT_PROGRESS_INTERVAL = 1.0
MAX_WAIT_SECONDS = 600

# One playlist item gets this many attempts before it is recorded as failed.
# Transient network/site errors are common in a long playlist, and a single
# retry exhausted item must never stop the rest of the run.
PLAYLIST_ITEM_MAX_ATTEMPTS = 5
PLAYLIST_ITEM_RETRY_BACKOFF = 0.2
PLAYLIST_ITEM_MAX_BACKOFF = 1.0

# A single (non-playlist) job gets this many automatic re-queues on a transient
# failure. The retry re-queues the row instead of downloading in place, so the
# Downloads tab keeps showing the job as in-flight and the user only ever sees a
# failure once the attempts are spent.
JOB_AUTO_RETRIES = 1


def _text(value: Any) -> str:
    """Return ``value`` as a trimmed, whitespace-collapsed string."""
    if value is None:
        return ""
    return " ".join(str(value).split())


@dataclass
class _DownloadOutcome:
    """Result of one asset download attempt."""

    asset_id: str | None = None
    error: str = ""
    cancelled: bool = False
    # Cleaned music metadata reported by ``download_video``; empty when the
    # source has no music tags.
    title: str = ""
    artist: str = ""
    album: str = ""


@dataclass
class _PlaylistProgress:
    """Progress context for one playlist item."""

    total: int
    completed: int
    position: int
    title: str


@dataclass
class _PlaylistContext:
    """Constants shared by every per-item job recording call."""

    job_id: str
    user_id: Any
    playlist_id: Any
    title: str
    options_hash: str
    format_selector: str
    total: int


class _PermanentItemError(Exception):
    """A playlist item failure that another attempt cannot fix."""


@dataclass
class _PlaylistItemAttempt:
    """Everything one attempt at a playlist item needs."""

    job: dict[str, Any]
    context: _PlaylistContext
    item: dict[str, Any]
    position: int
    item_title: str
    item_channel: str
    thumbnail: str | None
    entry_music: dict[str, str]


@dataclass
class _PlaylistItemOutcome:
    """Result of one attempt at a playlist item.

    ``retryable`` is False for permanent failures (no source URL, not a video,
    no stable identity) and unused for ``ready``/``cancelled``.
    """

    status: str
    message: str = ""
    asset_id: Any = None
    retryable: bool = True
    title: str = ""
    artist: str = ""
    album: str = ""
    source_url: str = ""


class _ProgressState:
    """Thread-safe progress snapshot shared with the yt-dlp hook."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._status = "downloading"
        self._progress = 0.0
        self._downloaded = 0
        self._total = 0
        self._speed = 0.0
        self._eta: int | None = None
        self._dirty = False

    def update(self, payload: dict[str, Any]) -> None:
        with self._lock:
            status = payload.get("status")
            if status in ("downloading", "processing"):
                self._status = status
            percent = payload.get("percent")
            if percent is not None:
                try:
                    self._progress = round(
                        max(0.0, min(100.0, float(percent))), 2
                    )
                except (TypeError, ValueError):
                    pass
            for attribute, key in (
                ("_downloaded", "downloaded_bytes"),
                ("_total", "total_bytes"),
            ):
                value = payload.get(key)
                if value is not None:
                    try:
                        setattr(self, attribute, max(0, int(value)))
                    except (TypeError, ValueError):
                        pass
            speed = payload.get("speed")
            if speed is not None:
                try:
                    setattr(self, "_speed", max(0.0, float(speed)))
                except (TypeError, ValueError):
                    pass
            eta = payload.get("eta")
            if eta is not None:
                try:
                    value = int(eta)
                    self._eta = value if value >= 0 else None
                except (TypeError, ValueError):
                    pass
            self._dirty = True

    def snapshot(self) -> tuple[dict[str, Any], bool]:
        with self._lock:
            data = {
                "status": self._status,
                "progress": self._progress,
                "downloaded_bytes": self._downloaded,
                "total_bytes": self._total,
                "speed": self._speed,
                "eta_seconds": self._eta,
            }
            dirty = self._dirty
            self._dirty = False
            return data, dirty


class Worker:
    """Bounded async job runner around the yt-dlp service."""

    def __init__(
        self,
        settings: Settings,
        db: Database,
        storage: Storage,
        *,
        ytdlp: Any = None,
        jobs: Any = None,
        assets: Any = None,
        playlists: Any = None,
        poll_interval: float = DEFAULT_POLL_INTERVAL,
        progress_interval: float = DEFAULT_PROGRESS_INTERVAL,
        lease_renew_seconds: int | None = None,
        wait_timeout: int | None = None,
        item_attempts: int = PLAYLIST_ITEM_MAX_ATTEMPTS,
        item_retry_backoff: float = PLAYLIST_ITEM_RETRY_BACKOFF,
        job_auto_retries: int = JOB_AUTO_RETRIES,
    ) -> None:
        self.settings = settings
        self.db = db
        self.storage = storage
        self.ytdlp = ytdlp or ytdlp_service
        self.jobs = jobs or jobs_service
        self.assets = assets or assets_service
        self.playlists = playlists or playlists_service
        self.poll_interval = max(0.001, float(poll_interval))
        self.progress_interval = max(0.001, float(progress_interval))
        self.lease_renew_seconds = (
            max(5, int(lease_renew_seconds))
            if lease_renew_seconds is not None
            else max(5, min(60, int(settings.job_lease_seconds) // 2))
        )
        self.wait_timeout = (
            max(1, int(wait_timeout))
            if wait_timeout is not None
            else min(MAX_WAIT_SECONDS, max(30, int(settings.job_lease_seconds)))
        )
        self.item_attempts = max(1, int(item_attempts))
        self.item_retry_backoff = max(0.0, float(item_retry_backoff))
        self.job_auto_retries = max(0, int(job_auto_retries))

        self._loop_task: asyncio.Task[None] | None = None
        self._tasks: set[asyncio.Task[None]] = set()
        self._cancel_events: dict[str, threading.Event] = {}
        self._started = False
        self._stop_event: asyncio.Event | None = None

    # -- lifecycle ----------------------------------------------------------

    async def start(self) -> None:
        """Recover stale jobs and start the dispatcher loop."""
        if self._started:
            return
        self._stop_event = asyncio.Event()
        self._started = True
        try:
            await self.jobs.recover_stale_jobs(
                self.db, self.settings.job_lease_seconds
            )
        except Exception:  # noqa: BLE001 - startup must not crash the app
            logger.exception("Stale job recovery failed")
        loop = asyncio.get_running_loop()
        self._loop_task = loop.create_task(
            self._run_loop(), name="vidfetch-worker"
        )

    async def stop(self) -> None:
        """Stop claiming jobs and abort active downloads."""
        if not self._started:
            return
        self._started = False
        if self._stop_event is not None:
            self._stop_event.set()
        for event in list(self._cancel_events.values()):
            event.set()
        if self._loop_task is not None:
            self._loop_task.cancel()
            await asyncio.gather(self._loop_task, return_exceptions=True)
            self._loop_task = None
        tasks = list(self._tasks)
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
        self._cancel_events.clear()

    @property
    def active_job_ids(self) -> set[str]:
        return set(self._cancel_events)

    async def request_cancel(self, job_id: Any) -> bool:
        """Cancel a queued job directly or signal an active download."""
        key = str(job_id)
        event = self._cancel_events.get(key)
        if event is not None:
            event.set()
            try:
                await self.jobs.update_job(self.db, key, cancel_requested=True)
            except Exception:  # noqa: BLE001 - the event is the critical part
                logger.exception("Failed to persist cancel_requested for %s", key)
            return True

        job = await self.jobs.get_job(self.db, key)
        if job is None:
            return False
        status = job.get("status")
        if status in TERMINAL_JOB_STATUSES:
            return False
        if status == "queued":
            await self.jobs.mark_cancelled(self.db, key)
        else:
            await self.jobs.update_job(self.db, key, cancel_requested=True)
        return True

    # -- dispatcher ---------------------------------------------------------

    async def _run_loop(self) -> None:
        stop_event = self._stop_event
        assert stop_event is not None
        while not stop_event.is_set():
            try:
                while len(self._tasks) < max(
                    1, int(self.settings.max_concurrent_downloads)
                ):
                    job = await self.jobs.claim_next_job(self.db)
                    if job is None:
                        break
                    task = asyncio.get_running_loop().create_task(
                        self._run_job_task(job),
                        name=f"vidfetch-job-{job.get('id')}",
                    )
                    self._tasks.add(task)
                    task.add_done_callback(self._tasks.discard)
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - the loop must survive
                logger.exception("Worker claim loop failed")
            try:
                await asyncio.wait_for(
                    stop_event.wait(), timeout=self.poll_interval
                )
            except asyncio.TimeoutError:
                continue

    async def _run_job_task(self, job: dict[str, Any]) -> None:
        key = str(job.get("id"))
        event = threading.Event()
        self._cancel_events[key] = event
        try:
            await self.process_job(job, cancel=event)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - last-resort job failure
            logger.exception("Unhandled error while processing job %s", key)
            try:
                await self.jobs.mark_failed(
                    self.db, key, "The download failed unexpectedly."
                )
            except Exception:  # noqa: BLE001
                logger.exception("Failed to mark job %s as failed", key)
        finally:
            self._cancel_events.pop(key, None)

    # -- job flow -----------------------------------------------------------

    async def process_job(
        self, job: dict[str, Any], cancel: threading.Event | None = None
    ) -> None:
        """Run one video job to a terminal state.

        Exposed for tests; the dispatcher creates the cancellation event.
        """
        key = str(job.get("id"))
        event = cancel or threading.Event()

        if job.get("cancel_requested"):
            await self.jobs.mark_cancelled(self.db, key)
            return
        if event.is_set():
            await self.jobs.mark_cancelled(self.db, key)
            return

        kind = job.get("kind", "video")
        if kind == "playlist":
            await self._process_playlist(job, event)
            return
        if kind != "video":
            await self.jobs.mark_failed(
                self.db, key, "Playlist item retries are not available yet."
            )
            return

        try:
            info = await asyncio.to_thread(
                self.ytdlp.get_info, job.get("source_url", ""), self.settings
            )
        except self.ytdlp.DownloadCancelled:
            await self.jobs.mark_cancelled(self.db, key)
            return
        except self.ytdlp.DownloadError as exc:
            await self._fail_job(
                job, exc.message, retryable=ytdlp_service.is_transient_error(exc.message)
            )
            return
        except Exception:  # noqa: BLE001 - unexpected extraction failure
            logger.exception("Metadata extraction failed for job %s", key)
            await self._fail_job(
                job, "Could not retrieve information for this URL."
            )
            return

        if event.is_set():
            await self.jobs.mark_cancelled(self.db, key)
            return

        if info.get("type") != "video":
            await self._fail_job(
                job,
                "Only single-video downloads are supported yet.",
                retryable=False,
            )
            return

        try:
            canonical = info.get("canonical_id") or self.assets.canonical_id(
                info.get("extractor_key") or "", str(info.get("id") or "")
            )
        except ValueError:
            canonical = ""
        if not canonical:
            await self._fail_job(
                job,
                "Could not determine a stable identity for this video.",
                retryable=False,
            )
            return

        title = info.get("title") or job.get("title") or "download"
        extractor_key = info.get("extractor_key") or ""
        channel = str(info.get("channel") or "").strip()
        duration = info.get("duration")
        fmt, _embed_subs = self.ytdlp.parse_intent(
            job.get("format_selector", "")
        )
        if fmt in ytdlp_service.AUDIO_FORMATS:
            # Music jobs keep the song, artist and album separate; the UI
            # renders "title" with "artist · album" underneath.
            metadata = ytdlp_service.music_metadata(
                info, fallback_artist=channel
            )
            title = metadata["title"]
            job_fields: dict[str, Any] = {
                "title": title,
                "artist": metadata["artist"],
                "album": metadata["album"],
            }
        else:
            # Video jobs keep the raw video title and channel.
            job_fields = {"title": title, "artist": channel}
        try:
            await self.jobs.update_job(self.db, key, **job_fields)
        except Exception:  # noqa: BLE001 - title persistence is best effort
            logger.exception("Failed to persist the title for job %s", key)
        try:
            duration_seconds = int(duration) if duration is not None else None
        except (TypeError, ValueError):
            duration_seconds = None

        try:
            claim = await self.assets.claim_asset(
                self.db,
                self.storage,
                canonical_id=canonical,
                extractor_key=extractor_key,
                source_url=job.get("source_url", ""),
                title=title,
                duration_seconds=duration_seconds,
                options_hash=job.get("options_hash", ""),
                format_selector=job.get("format_selector", ""),
                lease_seconds=self.settings.job_lease_seconds,
            )
        except Exception:  # noqa: BLE001 - DB failure must fail the job cleanly
            logger.exception("Asset claim failed for job %s", key)
            await self._fail_job(
                job, "The media cache is temporarily unavailable."
            )
            return

        if claim.cache_hit:
            await self.jobs.mark_ready(
                self.db, key, asset_id=claim.asset.get("id")
            )
            return

        if claim.wait:
            await self._wait_for_asset(job, claim.asset.get("id"), event)
            return

        await self._download_claimed(
            job, claim.asset, info, canonical, event
        )

    async def _fail_job(
        self,
        job: dict[str, Any],
        message: str,
        *,
        retryable: bool = True,
    ) -> None:
        """Fail one job, after one automatic retry of a transient error.

        The retry re-queues the same row, so a network blip never reaches the
        user as a failed download they have to clean up. A permanent failure
        (wrong kind of URL, no stable identity) is reported immediately, and a
        job that already used its attempts is terminal.
        """
        key = str(job.get("id"))
        if job.get("cancel_requested"):
            # The user cancelled while this attempt was running: that wins.
            await self.jobs.mark_cancelled(self.db, key)
            return
        used = int(job.get("attempts") or 0)
        if retryable and used < self.job_auto_retries:
            try:
                requeued = await self.jobs.requeue_job(self.db, key)
            except Exception:  # noqa: BLE001 - fall through to a clean failure
                logger.exception("Failed to re-queue job %s", key)
            else:
                if requeued is not None:
                    logger.info(
                        "Re-queued job %s after a transient failure (attempt %s)",
                        key,
                        used + 1,
                    )
                    return
        await self.jobs.mark_failed(self.db, key, message)

    # -- playlist flow ------------------------------------------------------

    async def _process_playlist(
        self, job: dict[str, Any], cancel: threading.Event
    ) -> None:
        """Resolve a playlist, reconcile its items, and download each asset."""
        job_id = str(job.get("id"))
        try:
            info = await asyncio.to_thread(
                self.ytdlp.get_info, job.get("source_url", ""), self.settings
            )
        except self.ytdlp.DownloadCancelled:
            await self.jobs.mark_cancelled(self.db, job_id)
            return
        except self.ytdlp.DownloadError as exc:
            await self.jobs.mark_failed(self.db, job_id, exc.message)
            return
        except Exception:  # noqa: BLE001 - unexpected extraction failure
            logger.exception("Playlist extraction failed for job %s", job_id)
            await self.jobs.mark_failed(
                self.db,
                job_id,
                "Could not retrieve information for this playlist.",
            )
            return

        if cancel.is_set():
            await self.jobs.mark_cancelled(self.db, job_id)
            return

        if info.get("type") != "playlist":
            await self.jobs.mark_failed(
                self.db, job_id, "This URL is not a playlist."
            )
            return

        canonical = (info.get("canonical_id") or "").strip()
        if not canonical:
            try:
                canonical = self.assets.canonical_id(
                    info.get("extractor_key") or "",
                    str(info.get("id") or ""),
                )
            except ValueError:
                canonical = ""
        if not canonical:
            await self.jobs.mark_failed(
                self.db,
                job_id,
                "Could not determine a stable identity for this playlist.",
            )
            return

        title = info.get("title") or job.get("title") or "Playlist"
        channel = info.get("channel") or ""
        entries = [
            entry
            for entry in (info.get("entries") or [])
            if isinstance(entry, dict)
        ]
        entry_channels = {
            str(entry.get("canonical_id") or ""): str(
                entry.get("channel") or ""
            )
            for entry in entries
            if entry.get("canonical_id")
        }
        # Flat entries may already carry music tags; the download extraction
        # usually has them even when the preview does not.
        entry_music = {
            str(entry.get("canonical_id") or ""): {
                key: _text(entry.get(key))
                for key in ("track", "artist", "album")
                if _text(entry.get(key))
            }
            for entry in entries
            if entry.get("canonical_id")
        }
        fmt, embed_subs = self.ytdlp.parse_intent(
            job.get("format_selector", "")
        )
        playlist_options = (
            job.get("options_hash")
            or options_hash(fmt, embed_subs, {"kind": "playlist"})
        )
        video_options = options_hash(fmt, embed_subs, {"kind": "video"})

        try:
            playlist = await self.playlists.upsert_playlist(
                self.db,
                user_id=job.get("user_id"),
                canonical_id=canonical,
                source_url=job.get("source_url", ""),
                title=title,
                channel=channel,
                item_count=len(entries),
                options_hash=playlist_options,
                format_selector=job.get("format_selector", ""),
            )
        except Exception:  # noqa: BLE001 - DB failure must fail the job cleanly
            logger.exception("Playlist upsert failed for job %s", job_id)
            await self.jobs.mark_failed(
                self.db,
                job_id,
                "The playlist could not be saved. Try again.",
            )
            return

        playlist_id = playlist.get("id")
        if playlist_id is None:
            await self.jobs.mark_failed(
                self.db,
                job_id,
                "The playlist could not be saved. Try again.",
            )
            return

        if not cancel.is_set():
            cover = await self._fetch_playlist_cover(
                info, playlist_id, cancel
            )
            if cover:
                try:
                    await self.playlists.update_playlist(
                        self.db, playlist_id, thumbnail_path=cover
                    )
                except Exception:  # noqa: BLE001 - cover is best effort
                    logger.exception(
                        "Failed to store playlist cover for %s", playlist_id
                    )

        try:
            items = await self.playlists.replace_items(
                self.db,
                playlist_id,
                [
                    {
                        "canonical_id": entry.get("canonical_id") or "",
                        "source_url": entry.get("url") or "",
                        "title": entry.get("title") or "",
                        "channel": (
                            entry.get("channel") or channel or ""
                        ),
                        "duration_seconds": entry.get("duration"),
                    }
                    for entry in entries
                ],
            )
        except Exception:  # noqa: BLE001
            logger.exception("Playlist item reconciliation failed for %s", job_id)
            await self.jobs.mark_failed(
                self.db,
                job_id,
                "The playlist items could not be saved. Try again.",
            )
            return

        total = len(items)
        context = _PlaylistContext(
            job_id=job_id,
            user_id=job.get("user_id"),
            playlist_id=playlist_id,
            title=title,
            options_hash=video_options,
            format_selector=job.get("format_selector", ""),
            total=total,
        )
        try:
            await self.playlists.update_playlist(
                self.db, playlist_id, status="downloading", item_count=total
            )
            await self.jobs.update_job(
                self.db,
                job_id,
                status="downloading",
                title=title,
                error="",
                progress=0,
                item_index=0,
                item_count=total,
                current_item_title="",
                current_item_progress=0,
                playlist_id=playlist_id,
            )
        except Exception:  # noqa: BLE001
            logger.exception("Failed to initialize playlist job %s", job_id)
            await self.jobs.mark_failed(
                self.db, job_id, "The playlist could not be started."
            )
            return

        if total == 0:
            message = "This playlist has no downloadable items."
            await self._finish_playlist_status(
                playlist_id, "failed", message
            )
            await self.jobs.mark_failed(self.db, job_id, message)
            return

        flat_thumbnails = {
            str(entry.get("canonical_id") or ""): entry.get("thumbnail")
            for entry in entries
            if entry.get("canonical_id")
        }
        successes = 0
        failures: list[str] = []
        cancelled = False

        for index, item in enumerate(items):
            position = int(item.get("position") or index + 1)
            entry_key = str(item.get("canonical_id") or "")
            attempt = _PlaylistItemAttempt(
                job=job,
                context=context,
                item=item,
                position=position,
                item_title=item.get("title") or f"Item {position}",
                item_channel=(
                    str(
                        item.get("channel")
                        or entry_channels.get(entry_key, "")
                        or channel
                        or ""
                    ).strip()
                ),
                thumbnail=flat_thumbnails.get(entry_key),
                entry_music=entry_music.get(entry_key, {}),
            )
            result = await self._process_playlist_item(
                attempt, cancel, successes
            )
            if result.status == "cancelled":
                cancelled = True
                await self._cancel_remaining_items(
                    playlist_id, items[index + 1 :]
                )
                break
            if result.status == "ready":
                successes += 1
                continue
            failures.append(result.message)

        if cancelled:
            await self._finish_playlist_status(
                playlist_id, "cancelled", ""
            )
            await self.jobs.mark_cancelled(self.db, job_id)
            return

        if successes == 0:
            summary = self._failure_summary(failures, total)
            await self._finish_playlist_status(
                playlist_id, "failed", summary
            )
            await self.jobs.mark_failed(self.db, job_id, summary)
            return

        playlist_status = "partial" if failures else "ready"
        note = self._failure_summary(failures, total) if failures else ""
        await self._finish_playlist_status(
            playlist_id, playlist_status, note
        )
        await self.jobs.update_job(
            self.db,
            job_id,
            status="ready",
            progress=100,
            item_index=total,
            item_count=total,
            current_item_title="",
            current_item_progress=100,
            error=note,
            completed_at=datetime.now(timezone.utc),
        )

    async def _process_playlist_item(
        self,
        attempt: _PlaylistItemAttempt,
        cancel: threading.Event,
        successes: int,
    ) -> _PlaylistItemOutcome:
        """Run one playlist item to a terminal state, retrying transient errors.

        An item gets ``self.item_attempts`` attempts. Permanent failures (no
        source URL, not a video, no stable identity) and cancellations stop the
        retries immediately. Whatever happens, the item is recorded once, with
        the last reason: one exhausted item never stops the run, and the number
        of attempts never leaks into the number of list entries.
        """
        context = attempt.context
        outcome = _PlaylistItemOutcome(status="failed")
        for number in range(1, self.item_attempts + 1):
            if cancel.is_set():
                return await self._cancel_playlist_item(attempt)
            await self._mark_item_downloading(attempt, successes)
            try:
                outcome = await self._attempt_playlist_item(
                    attempt, cancel, successes
                )
            except self.ytdlp.DownloadCancelled:
                return await self._cancel_playlist_item(attempt)
            except _PermanentItemError as exc:
                outcome = _PlaylistItemOutcome(
                    status="failed",
                    message=self.ytdlp.redact_sensitive(str(exc))[:500],
                    retryable=False,
                )
            except self.ytdlp.DownloadError as exc:
                outcome = _PlaylistItemOutcome(
                    status="failed",
                    message=self.ytdlp.redact_sensitive(exc.message)[:500],
                )
            except Exception:  # noqa: BLE001 - retry unexpected failures
                logger.exception(
                    "Playlist item %s:%s failed to download",
                    context.playlist_id,
                    attempt.position,
                )
                outcome = _PlaylistItemOutcome(
                    status="failed",
                    message="The download failed unexpectedly. Try again.",
                )

            if outcome.status == "cancelled":
                return await self._cancel_playlist_item(
                    attempt, error=outcome.message
                )
            if outcome.status == "ready":
                await self._mark_item_ready(
                    context,
                    attempt.item,
                    position=attempt.position,
                    asset_id=outcome.asset_id,
                    successes=successes + 1,
                    artist=outcome.artist,
                    source_url=outcome.source_url,
                    title=outcome.title or attempt.item_title,
                    album=outcome.album,
                )
                return outcome
            if not outcome.retryable or number == self.item_attempts:
                break
            if not await self._sleep_unless_cancelled(
                self._retry_delay(number), cancel
            ):
                return await self._cancel_playlist_item(attempt)

        safe = self.ytdlp.redact_sensitive(outcome.message)[:500]
        await self._mark_item_failed(
            context,
            attempt.item,
            position=attempt.position,
            message=safe,
            artist=outcome.artist or attempt.item_channel,
            source_url=(
                outcome.source_url or attempt.item.get("source_url") or ""
            ),
            title=outcome.title or attempt.item_title,
        )
        await self._update_playlist_job_progress(
            context.job_id, attempt.position, context.total, successes
        )
        return _PlaylistItemOutcome(status="failed", message=safe)

    async def _attempt_playlist_item(
        self,
        attempt: _PlaylistItemAttempt,
        cancel: threading.Event,
        successes: int,
    ) -> _PlaylistItemOutcome:
        """Make exactly one attempt at downloading one playlist item."""
        context = attempt.context
        job = attempt.job
        item = attempt.item
        position = attempt.position
        playlist_id = context.playlist_id

        item_info = await self._resolve_playlist_item(
            item,
            cancel,
            thumbnail=attempt.thumbnail,
            channel=attempt.item_channel,
        )
        if cancel.is_set():
            return _PlaylistItemOutcome(status="cancelled")

        item_artist = str(
            item_info.get("channel") or attempt.item_channel or ""
        ).strip()
        source_url = (
            item_info.get("webpage_url") or item.get("source_url") or ""
        )
        music_info = {**item_info, **attempt.entry_music}
        item_music = ytdlp_service.music_metadata(
            music_info, fallback_artist=item_artist
        )
        item_artist = item_music["artist"] or item_artist
        item_album = item_music["album"]
        resolved_title = item_music["title"] or attempt.item_title

        def ready(asset_id: Any, **fields: str) -> _PlaylistItemOutcome:
            return _PlaylistItemOutcome(
                status="ready",
                asset_id=asset_id,
                title=fields.get("title") or resolved_title,
                artist=fields.get("artist") or item_artist,
                album=fields.get("album") or item_album,
                source_url=source_url,
            )

        def failed(
            message: str, *, retryable: bool = True
        ) -> _PlaylistItemOutcome:
            return _PlaylistItemOutcome(
                status="failed",
                message=self.ytdlp.redact_sensitive(message)[:500],
                retryable=retryable,
                title=resolved_title,
                artist=item_artist,
                album=item_album,
                source_url=source_url,
            )

        item_canonical = (item_info.get("canonical_id") or "").strip()
        if not item_canonical:
            try:
                item_canonical = self.assets.canonical_id(
                    item_info.get("extractor_key") or "",
                    str(item_info.get("id") or ""),
                )
            except ValueError:
                item_canonical = ""
        if not item_canonical:
            return failed(
                "Could not determine a stable identity for this video.",
                retryable=False,
            )

        if (
            not item.get("canonical_id")
            or not item.get("source_url")
            or not item.get("title")
        ):
            try:
                await self.playlists.update_item(
                    self.db,
                    playlist_id,
                    position,
                    status="downloading",
                    canonical_id=item_canonical,
                    source_url=source_url,
                    title=resolved_title,
                    channel=item_artist,
                    duration_seconds=item_info.get("duration"),
                )
            except Exception:  # noqa: BLE001 - metadata cache is best effort
                logger.exception(
                    "Failed to cache metadata for playlist item %s:%s",
                    playlist_id,
                    position,
                )

        duration = item_info.get("duration")
        if duration is None:
            duration = item.get("duration_seconds")
        try:
            duration_seconds = int(duration) if duration is not None else None
        except (TypeError, ValueError):
            duration_seconds = None

        try:
            claim = await self.assets.claim_asset(
                self.db,
                self.storage,
                canonical_id=item_canonical,
                extractor_key=item_info.get("extractor_key") or "",
                source_url=source_url,
                title=resolved_title,
                duration_seconds=duration_seconds,
                options_hash=context.options_hash,
                format_selector=job.get("format_selector", ""),
                lease_seconds=self.settings.job_lease_seconds,
            )
        except Exception:  # noqa: BLE001 - DB failure is retried per item
            logger.exception(
                "Asset claim failed for playlist item %s:%s",
                playlist_id,
                position,
            )
            return failed("The media cache is temporarily unavailable.")

        if claim.cache_hit:
            return ready(claim.asset.get("id"))

        if claim.wait:
            await self.jobs.update_job(
                self.db, context.job_id, status="processing"
            )
            state, message = await self._await_asset(
                claim.asset.get("id"), cancel
            )
            if state == "ready":
                return ready(claim.asset.get("id"))
            if state == "cancelled":
                return _PlaylistItemOutcome(status="cancelled")
            # The claim handed this item to a *sibling job* that holds the
            # asset lease, and ``_await_asset`` already blocked for the whole
            # ``wait_timeout`` waiting for it. That is not a transient network
            # error, so it is not retried: a retry would re-enter the same wait
            # on the same in-flight asset and multiply the time one item can
            # hold a worker slot by the attempt budget. One wait per item.
            return failed(message, retryable=False)

        progress_context = _PlaylistProgress(
            total=context.total,
            completed=successes,
            position=position,
            title=attempt.item_title,
        )
        outcome = await self._download_claimed(
            job,
            claim.asset,
            item_info,
            item_canonical,
            cancel,
            playlist=progress_context,
        )
        if outcome.cancelled:
            return _PlaylistItemOutcome(
                status="cancelled", message=outcome.error
            )
        if outcome.asset_id:
            return ready(
                outcome.asset_id,
                title=outcome.title,
                artist=outcome.artist,
                album=outcome.album,
            )
        return failed(outcome.error or "The video could not be downloaded.")

    def _retry_delay(self, number: int) -> float:
        """Backoff before the attempt after ``number``; short and capped."""
        return min(
            PLAYLIST_ITEM_MAX_BACKOFF,
            self.item_retry_backoff * (2 ** max(0, number - 1)),
        )

    async def _sleep_unless_cancelled(
        self, seconds: float, cancel: threading.Event
    ) -> bool:
        """Sleep up to ``seconds``, waking early on cancel; False if cancelled."""
        loop = asyncio.get_running_loop()
        deadline = loop.time() + max(0.0, float(seconds))
        while True:
            if cancel.is_set():
                return False
            remaining = deadline - loop.time()
            if remaining <= 0:
                return True
            await asyncio.sleep(min(self.poll_interval, remaining))

    async def _mark_item_downloading(
        self, attempt: _PlaylistItemAttempt, successes: int
    ) -> None:
        """Mark one item (and the playlist job) as downloading."""
        context = attempt.context
        total = max(0, int(context.total or 0))
        progress = round(successes / total * 100, 2) if total else 0
        try:
            await self.jobs.update_job(
                self.db,
                context.job_id,
                status="downloading",
                item_index=attempt.position,
                item_count=total,
                current_item_title=attempt.item_title,
                current_item_progress=0,
                progress=progress,
            )
        except Exception:  # noqa: BLE001 - progress is best effort
            logger.exception(
                "Failed to mark playlist job %s downloading", context.job_id
            )
        try:
            await self.playlists.update_item(
                self.db,
                context.playlist_id,
                attempt.position,
                status="downloading",
                error="",
            )
        except Exception:  # noqa: BLE001 - item status is best effort
            logger.exception(
                "Failed to mark playlist item %s:%s downloading",
                context.playlist_id,
                attempt.position,
            )

    async def _cancel_playlist_item(
        self, attempt: _PlaylistItemAttempt, *, error: str = ""
    ) -> _PlaylistItemOutcome:
        """Record one cancelled item and report it to the caller."""
        await self._mark_item_cancelled(
            attempt.context.playlist_id, attempt.position, error=error
        )
        return _PlaylistItemOutcome(status="cancelled")

    async def _resolve_playlist_item(
        self,
        item: dict[str, Any],
        cancel: threading.Event,
        *,
        thumbnail: str | None = None,
        channel: str = "",
    ) -> dict[str, Any]:
        """Return enough video metadata to claim and download one item.

        Flat entries often already carry their canonical id. In that case no
        extra network extraction is needed; otherwise the item URL is resolved
        lazily and the result is cached on the playlist item.
        """
        source_url = str(item.get("source_url") or "").strip()
        canonical = str(item.get("canonical_id") or "").strip()

        if canonical and source_url:
            extractor_key, _, media_id = canonical.partition(":")
            return {
                "type": "video",
                "id": media_id or None,
                "title": item.get("title") or "download",
                "canonical_id": canonical,
                "extractor_key": extractor_key,
                "duration": item.get("duration_seconds"),
                "thumbnail": thumbnail,
                "webpage_url": source_url,
                "channel": item.get("channel") or channel or "",
            }

        if not source_url:
            raise _PermanentItemError(
                "This playlist item has no source URL."
            )

        info = await asyncio.to_thread(
            self.ytdlp.get_info, source_url, self.settings
        )
        if cancel.is_set():
            raise self.ytdlp.DownloadCancelled()
        if info.get("type") != "video":
            raise _PermanentItemError(
                "This playlist item is not a video."
            )
        return info

    async def _record_playlist_item_job(
        self,
        context: _PlaylistContext,
        item: dict[str, Any],
        *,
        status: str,
        position: int,
        asset_id: Any = None,
        error: str = "",
        artist: str = "",
        album: str = "",
        source_url: str = "",
        title: str = "",
    ) -> Any:
        """Record one terminal playlist item job, returning its id."""
        try:
            record = await self.jobs.record_playlist_item_job(
                self.db,
                user_id=context.user_id,
                playlist_id=context.playlist_id,
                source_url=source_url or item.get("source_url") or "",
                title=title or item.get("title") or f"Item {position}",
                options_hash=context.options_hash,
                format_selector=context.format_selector,
                status=status,
                asset_id=asset_id,
                error=error,
                artist=artist,
                album=album or context.title,
                item_index=position,
                item_count=context.total,
                job_id=item.get("job_id"),
            )
        except Exception:  # noqa: BLE001 - job progress must not abort the run
            logger.exception(
                "Failed to record playlist item job %s:%s",
                context.playlist_id,
                position,
            )
            return None
        return (record or {}).get("id")

    async def _mark_item_ready(
        self,
        context: _PlaylistContext,
        item: dict[str, Any],
        *,
        position: int,
        asset_id: Any,
        successes: int,
        artist: str = "",
        album: str = "",
        source_url: str = "",
        title: str = "",
    ) -> None:
        item_job_id = await self._record_playlist_item_job(
            context,
            item,
            status="ready",
            position=position,
            asset_id=asset_id,
            artist=artist,
            album=album,
            source_url=source_url,
            title=title,
        )
        fields: dict[str, Any] = {
            "status": "ready",
            "asset_id": asset_id,
            "error": "",
        }
        if item_job_id is not None:
            fields["job_id"] = item_job_id
        try:
            await self.playlists.update_item(
                self.db,
                context.playlist_id,
                position,
                **fields,
            )
        except Exception:  # noqa: BLE001 - job completion can still proceed
            logger.exception(
                "Failed to mark playlist item %s:%s ready",
                context.playlist_id,
                position,
            )
        progress = (
            round(successes / context.total * 100, 2)
            if context.total
            else 100
        )
        await self.jobs.update_job(
            self.db,
            context.job_id,
            progress=progress,
            item_index=position,
            item_count=context.total,
            current_item_progress=100,
        )

    async def _mark_item_failed(
        self,
        context: _PlaylistContext,
        item: dict[str, Any],
        *,
        position: int,
        message: str,
        artist: str = "",
        source_url: str = "",
        title: str = "",
    ) -> None:
        safe = self.ytdlp.redact_sensitive(message)[:500]
        item_job_id = await self._record_playlist_item_job(
            context,
            item,
            status="failed",
            position=position,
            error=safe,
            artist=artist,
            source_url=source_url,
            title=title,
        )
        fields: dict[str, Any] = {"status": "failed", "error": safe}
        if item_job_id is not None:
            fields["job_id"] = item_job_id
        try:
            await self.playlists.update_item(
                self.db,
                context.playlist_id,
                position,
                **fields,
            )
        except Exception:  # noqa: BLE001 - continue with other items
            logger.exception(
                "Failed to mark playlist item %s:%s failed",
                context.playlist_id,
                position,
            )

    async def _mark_item_cancelled(
        self, playlist_id: Any, position: int, *, error: str = ""
    ) -> None:
        try:
            await self.playlists.update_item(
                self.db,
                playlist_id,
                position,
                status="cancelled",
                error=self.ytdlp.redact_sensitive(error)[:500],
            )
        except Exception:  # noqa: BLE001
            logger.exception(
                "Failed to mark playlist item %s:%s cancelled",
                playlist_id,
                position,
            )

    async def _cancel_remaining_items(
        self, playlist_id: Any, items: list[dict[str, Any]]
    ) -> None:
        for item in items:
            if item.get("status") == "ready":
                continue
            position = int(item.get("position") or 0)
            if position <= 0:
                continue
            await self._mark_item_cancelled(playlist_id, position)

    async def _update_playlist_job_progress(
        self, job_id: str, position: int, total: int, successes: int
    ) -> None:
        progress = round(successes / total * 100, 2) if total else 0
        await self.jobs.update_job(
            self.db,
            job_id,
            progress=progress,
            item_index=position,
            item_count=total,
            current_item_progress=0,
        )

    async def _finish_playlist_status(
        self, playlist_id: Any, status: str, error: str
    ) -> None:
        try:
            await self.playlists.update_playlist(
                self.db, playlist_id, status=status
            )
        except Exception:  # noqa: BLE001 - job status still matters
            logger.exception(
                "Failed to mark playlist %s as %s", playlist_id, status
            )
        if error:
            logger.info("Playlist %s finished %s: %s", playlist_id, status, error)

    @staticmethod
    def _failure_summary(failures: list[str], total: int) -> str:
        if not failures:
            return ""
        summary = f"{len(failures)} of {total} items failed."
        first = failures[0].strip()
        if first:
            summary = f"{summary} {first}"
        return summary[:500]

    async def _fetch_playlist_cover(
        self, info: dict[str, Any], playlist_id: Any, cancel: threading.Event
    ) -> str | None:
        url = info.get("thumbnail")
        if not url or cancel.is_set():
            return None
        try:
            relative = playlists_service.playlist_cover_path(playlist_id)
            destination = self.storage.validate_relative_path(relative)
        except (ValueError, StorageError):
            return None
        try:
            downloaded = await asyncio.to_thread(
                self.ytdlp.download_thumbnail,
                url,
                destination,
                self.settings,
            )
        except Exception:  # noqa: BLE001 - covers are optional
            logger.exception(
                "Playlist cover download failed for %s", playlist_id
            )
            return None
        return relative if downloaded else None

    # -- waiting on another download ---------------------------------------

    async def _wait_for_asset(
        self, job: dict[str, Any], asset_id: Any, cancel: threading.Event
    ) -> None:
        job_id = str(job.get("id"))
        if asset_id is None:
            await self._fail_job(
                job, "The media cache is temporarily unavailable."
            )
            return
        await self.jobs.update_job(self.db, job_id, status="processing")
        state, message = await self._await_asset(asset_id, cancel)
        if state == "ready":
            await self.jobs.mark_ready(self.db, job_id, asset_id=asset_id)
        elif state == "cancelled":
            await self.jobs.mark_cancelled(self.db, job_id)
        else:
            await self._fail_job(job, message)

    async def _await_asset(
        self, asset_id: Any, cancel: threading.Event
    ) -> tuple[str, str]:
        """Poll a processing asset and report ready/failed/cancelled."""
        if asset_id is None:
            return (
                "failed",
                "The media cache is temporarily unavailable.",
            )
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.wait_timeout
        while loop.time() < deadline:
            if cancel.is_set():
                return "cancelled", "Download cancelled."
            try:
                asset = await self.assets.get_asset(self.db, asset_id)
            except Exception:  # noqa: BLE001 - retry until the deadline
                logger.exception("Asset poll failed for %s", asset_id)
                asset = None
            status = (asset or {}).get("status")
            if status == "ready":
                return "ready", ""
            if status == "failed":
                return (
                    "failed",
                    "The existing download of this video failed. Try again.",
                )
            await asyncio.sleep(self.poll_interval)

        return (
            "failed",
            "Timed out waiting for an existing download of this video.",
        )

    # -- downloading --------------------------------------------------------

    async def _download_claimed(
        self,
        job: dict[str, Any],
        asset: dict[str, Any],
        info: dict[str, Any],
        canonical: str,
        cancel: threading.Event,
        *,
        playlist: _PlaylistProgress | None = None,
    ) -> _DownloadOutcome:
        job_id = str(job.get("id"))
        asset_id = str(asset.get("id"))
        fmt, embed_subs = self.ytdlp.parse_intent(
            job.get("format_selector", "")
        )

        workdir = self.storage.root / ".tmp" / self._safe_job_dir(job_id)
        state = _ProgressState()
        flusher: asyncio.Task[None] | None = None
        renewer: asyncio.Task[None] | None = None
        asset_ready = False
        try:
            workdir.mkdir(parents=True, exist_ok=True)
            fields: dict[str, Any] = {
                "status": "downloading",
                "error": "",
                "progress": 0,
                "current_item_title": info.get("title") or "",
            }
            if playlist is None:
                fields["asset_id"] = asset.get("id")
            else:
                fields.update(
                    {
                        "item_index": playlist.position,
                        "item_count": playlist.total,
                        "current_item_progress": 0,
                    }
                )
            await self.jobs.update_job(self.db, job_id, **fields)
            flusher = asyncio.get_running_loop().create_task(
                self._flush_progress(job_id, state, playlist),
                name=f"progress-{job_id}",
            )
            renewer = asyncio.get_running_loop().create_task(
                self._renew_lease(asset_id), name=f"lease-{asset_id}"
            )

            download_url = job.get("source_url", "")
            if playlist is not None:
                download_url = (
                    info.get("webpage_url")
                    or info.get("original_url")
                    or download_url
                )
            result = await asyncio.to_thread(
                self.ytdlp.download_video,
                download_url,
                fmt,
                embed_subs,
                workdir,
                state.update,
                cancel.is_set,
                self.settings,
            )

            if cancel.is_set():
                raise self.ytdlp.DownloadCancelled()

            await self._stop_task(flusher)
            flusher = None
            await self._persist_progress(job_id, state, playlist)

            source = Path(result["filepath"])
            title = result.get("title") or info.get("title") or "download"
            extension = (
                result.get("ext")
                or source.suffix.lstrip(".")
                or "mp4"
            )
            final_path = self.storage.final_path(
                asset_id, title, canonical, extension
            )
            self.storage.atomic_finalize(source, final_path)
            relative = final_path.relative_to(self.storage.root).as_posix()
            size = final_path.stat().st_size
            extension = final_path.suffix.lstrip(".").lower() or extension

            thumbnail_path = await self._fetch_thumbnail(
                info, asset_id, cancel
            )

            await self.assets.mark_ready(
                self.db,
                asset_id,
                file_path=relative,
                file_size_bytes=size,
                output_ext=extension,
                thumbnail_path=thumbnail_path,
            )
            asset_ready = True
            if playlist is None:
                await self.jobs.mark_ready(
                    self.db, job_id, asset_id=asset.get("id")
                )
            return _DownloadOutcome(
                asset_id=asset_id,
                title=str(result.get("title") or info.get("title") or ""),
                artist=str(result.get("artist") or ""),
                album=str(result.get("album") or ""),
            )
        except self.ytdlp.DownloadCancelled:
            message = await self._fail_claimed(
                job_id,
                asset_id,
                asset_ready,
                "Download cancelled.",
                cancelled=True,
                job=job if playlist is None else None,
            )
            return _DownloadOutcome(error=message, cancelled=True)
        except self.ytdlp.DownloadError as exc:
            message = await self._fail_claimed(
                job_id,
                asset_id,
                asset_ready,
                exc.message,
                job=job if playlist is None else None,
                retryable=ytdlp_service.is_transient_error(exc.message),
            )
            return _DownloadOutcome(error=message)
        except (OSError, StorageError) as exc:
            logger.warning("Storage failure for job %s: %s", job_id, type(exc).__name__)
            message = await self._fail_claimed(
                job_id,
                asset_id,
                asset_ready,
                "The downloaded file could not be stored. Check server storage "
                "and try again.",
                job=job if playlist is None else None,
                retryable=False,
            )
            return _DownloadOutcome(error=message)
        except Exception:  # noqa: BLE001 - unexpected failure
            logger.exception("Download failed for job %s", job_id)
            message = await self._fail_claimed(
                job_id,
                asset_id,
                asset_ready,
                "The download failed unexpectedly. Try again.",
                job=job if playlist is None else None,
            )
            return _DownloadOutcome(error=message)
        finally:
            await self._stop_task(flusher)
            await self._stop_task(renewer)
            shutil.rmtree(workdir, ignore_errors=True)

    async def _fail_claimed(
        self,
        job_id: str,
        asset_id: str,
        asset_ready: bool,
        message: str,
        *,
        cancelled: bool = False,
        job: dict[str, Any] | None = None,
        retryable: bool = True,
    ) -> str:
        """Fail the claimed asset, and the job when ``job`` is given.

        ``job`` is None for a playlist item, whose run reports its own per-item
        failures and must never fail the playlist job that owns it.
        """
        safe = self.ytdlp.redact_sensitive(message)[:500]
        if not asset_ready:
            try:
                await self.assets.mark_failed(self.db, asset_id, safe)
            except Exception:  # noqa: BLE001
                logger.exception("Failed to mark asset %s failed", asset_id)
        if job is not None:
            if cancelled:
                await self.jobs.mark_cancelled(self.db, job_id)
            else:
                await self._fail_job(job, safe, retryable=retryable)
        return safe

    async def _fetch_thumbnail(
        self, info: dict[str, Any], asset_id: str, cancel: threading.Event
    ) -> str | None:
        url = info.get("thumbnail")
        if not url or cancel.is_set():
            return None
        relative = f"thumbnails/{asset_id}.jpg"
        try:
            destination = self.storage.validate_relative_path(relative)
        except (StorageError, ValueError):
            return None
        try:
            downloaded = await asyncio.to_thread(
                self.ytdlp.download_thumbnail,
                url,
                destination,
                self.settings,
            )
        except Exception:  # noqa: BLE001 - thumbnails are optional
            logger.exception("Thumbnail download failed for asset %s", asset_id)
            return None
        return relative if downloaded else None

    # -- progress and leases ------------------------------------------------

    async def _flush_progress(
        self,
        job_id: str,
        state: _ProgressState,
        playlist: _PlaylistProgress | None = None,
    ) -> None:
        try:
            while True:
                await asyncio.sleep(self.progress_interval)
                await self._persist_progress(job_id, state, playlist)
        except asyncio.CancelledError:
            raise

    async def _persist_progress(
        self,
        job_id: str,
        state: _ProgressState,
        playlist: _PlaylistProgress | None = None,
    ) -> None:
        data, dirty = state.snapshot()
        if not dirty:
            return
        fields: dict[str, Any] = {
            "status": data["status"],
            "progress": data["progress"],
            "downloaded_bytes": data["downloaded_bytes"],
            "total_bytes": data["total_bytes"],
            "speed": data["speed"],
        }
        if playlist is not None:
            item_progress = float(data["progress"])
            overall = 0.0
            if playlist.total > 0:
                overall = (
                    playlist.completed + item_progress / 100.0
                ) / playlist.total * 100.0
            fields.update(
                {
                    "progress": round(min(100.0, max(0.0, overall)), 2),
                    "item_index": playlist.position,
                    "item_count": playlist.total,
                    "current_item_title": playlist.title,
                    "current_item_progress": round(
                        min(100.0, max(0.0, item_progress)), 2
                    ),
                }
            )
        if data["eta_seconds"] is not None:
            fields["eta_seconds"] = data["eta_seconds"]
        try:
            await self.jobs.update_job(self.db, job_id, **fields)
        except Exception:  # noqa: BLE001 - progress is best effort
            logger.exception("Failed to persist progress for job %s", job_id)

    async def _renew_lease(self, asset_id: str) -> None:
        try:
            while True:
                await asyncio.sleep(self.lease_renew_seconds)
                try:
                    await self.assets.renew_lease(
                        self.db, asset_id, self.settings.job_lease_seconds
                    )
                except Exception:  # noqa: BLE001 - keep trying
                    logger.exception("Failed to renew lease for asset %s", asset_id)
        except asyncio.CancelledError:
            raise

    @staticmethod
    async def _stop_task(task: asyncio.Task[None] | None) -> None:
        if task is None or task.done():
            return
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    @staticmethod
    def _safe_job_dir(job_id: str) -> str:
        """Keep the temp directory name safe even for odd job identifiers."""
        candidate = "".join(
            character
            for character in str(job_id)
            if character.isalnum() or character in "-_."
        )
        return candidate or "job"
