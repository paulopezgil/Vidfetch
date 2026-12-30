"""User-scoped metadata, download, and job endpoints.

Every route requires an authenticated, approved user and only ever exposes the
caller's own jobs. Another user's job is reported as 404, never 403, so its
existence is not leaked. Admin-wide job views are deliberately absent from this
router.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from ...core.config import Settings
from ...core.db import DB_UNAVAILABLE, Database
from ...models.schemas import (
    DownloadJobList,
    SearchResultListOut,
    SearchResultOut,
    DownloadJobOut,
    DownloadRequest,
    InfoOut,
    InfoRequest,
    JobStatus,
    ProfileOut,
)
from ...services import jobs, search, ytdlp
from ...services.options import options_hash
from ..deps import get_db, get_settings, require_approved
from ..errors import ApiError

router = APIRouter(tags=["downloads"])
_TERMINAL = frozenset({"ready", "failed", "cancelled"})


def _unavailable() -> ApiError:
    return ApiError(
        503,
        "service_unavailable",
        "The service is temporarily unavailable.",
    )


def _not_found() -> ApiError:
    return ApiError(404, "job_not_found", "Download job not found.")


@router.post("/api/info", response_model=InfoOut)
async def resolve_info(
    payload: InfoRequest,
    profile: ProfileOut = Depends(require_approved),
    settings: Settings = Depends(get_settings),
) -> InfoOut:
    """Resolve video or playlist metadata without downloading."""
    try:
        info = await run_in_threadpool(ytdlp.get_info, payload.url, settings)
    except ytdlp.DownloadError as exc:
        raise ApiError(400, exc.code, exc.message) from exc
    try:
        return InfoOut.model_validate(info)
    except ValidationError as exc:
        raise ApiError(
            500,
            "info_failed",
            "The site returned metadata that could not be understood.",
        ) from exc


@router.get("/api/search", response_model=SearchResultListOut)
async def search_youtube(
    q: str = Query(default=""),
    limit: int | None = Query(default=None),
    profile: ProfileOut = Depends(require_approved),
    settings: Settings = Depends(get_settings),
) -> SearchResultListOut:
    """Search YouTube (#46).

    The query is data, never a URL: the server builds the ``ytsearch`` target,
    so this endpoint cannot be pointed at another host. Failures are reported
    as clean API errors; the frontend retries quietly and only ever shows its
    own single late message.
    """
    try:
        items = await run_in_threadpool(search.search, q, settings, limit=limit)
    except search.SearchDisabled as exc:
        raise ApiError(404, "search_disabled", "Search is not enabled.") from exc
    except ytdlp.DownloadError as exc:
        status = 400 if exc.code == "invalid_query" else 502
        raise ApiError(status, exc.code, exc.message) from exc
    return SearchResultListOut(
        query=search.normalize_query(q),
        items=[SearchResultOut.model_validate(item) for item in items],
    )


@router.post("/api/downloads", response_model=DownloadJobOut)
async def create_download(
    payload: DownloadRequest,
    idempotency_header: str | None = Header(
        default=None, alias="Idempotency-Key"
    ),
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> DownloadJobOut:
    """Queue a video or playlist download, idempotent on the client's key."""
    if db is None:
        raise _unavailable()
    if payload.playlist_id is not None:
        raise ApiError(
            400,
            "invalid_request",
            "Per-item playlist retries are not available yet.",
        )

    key = (idempotency_header or payload.idempotency_key or "").strip() or None
    if key is not None and len(key) > 200:
        raise ApiError(400, "invalid_request", "The idempotency key is too long.")

    selector = ytdlp.encode_intent(payload.format, payload.embed_subs)
    digest = options_hash(
        payload.format, payload.embed_subs, extra={"kind": payload.kind}
    )
    try:
        row = await jobs.create_job(
            db,
            user_id=profile.id,
            kind=payload.kind,
            source_url=payload.url,
            title="",
            options_hash=digest,
            format_selector=selector,
            idempotency_key=key,
        )
    except ValueError as exc:
        raise ApiError(400, "invalid_request", "Invalid download request.") from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    return DownloadJobOut.model_validate(row)


@router.get("/api/downloads", response_model=DownloadJobList)
async def list_downloads(
    status: JobStatus | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> DownloadJobList:
    """List the caller's jobs, newest first."""
    if db is None:
        raise _unavailable()
    try:
        rows, total = await jobs.list_jobs(
            db,
            profile.id,
            status=status,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise ApiError(400, "invalid_request", "Invalid job filter.") from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    return DownloadJobList(
        items=[DownloadJobOut.model_validate(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/api/downloads/{job_id}", response_model=DownloadJobOut)
async def get_download(
    job_id: UUID,
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> DownloadJobOut:
    """Return one of the caller's jobs; 404 for anyone else's."""
    if db is None:
        raise _unavailable()
    try:
        row = await jobs.get_job(db, job_id, user_id=profile.id)
    except ValueError as exc:
        raise _not_found() from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if row is None:
        raise _not_found()
    return DownloadJobOut.model_validate(row)


@router.post("/api/downloads/{job_id}/cancel", response_model=DownloadJobOut)
async def cancel_download(
    job_id: UUID,
    request: Request,
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> DownloadJobOut:
    """Request cancellation of one of the caller's jobs."""
    if db is None:
        raise _unavailable()
    try:
        row = await jobs.get_job(db, job_id, user_id=profile.id)
    except ValueError as exc:
        raise _not_found() from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if row is None:
        raise _not_found()
    if row.get("status") in _TERMINAL:
        return DownloadJobOut.model_validate(row)

    worker: Any = getattr(request.app.state, "worker", None)
    try:
        if worker is not None:
            await worker.request_cancel(job_id)
        else:
            row = await jobs.request_cancel(db, job_id) or row
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc

    try:
        refreshed = await jobs.get_job(db, job_id, user_id=profile.id)
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    return DownloadJobOut.model_validate(refreshed or row)


@router.post("/api/downloads/{job_id}/retry", response_model=DownloadJobOut)
async def retry_download(
    job_id: UUID,
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> DownloadJobOut:
    """Re-queue one of the caller's failed or cancelled jobs."""
    if db is None:
        raise _unavailable()
    try:
        row = await jobs.get_job(db, job_id, user_id=profile.id)
    except ValueError as exc:
        raise _not_found() from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if row is None:
        raise _not_found()
    # A per-item row is the record of a playlist run, not a download of its
    # own: re-queueing it would only be failed again by the dispatcher, and the
    # item is retried through its playlist or as a fresh single download.
    if row.get("status") not in jobs.RETRYABLE_STATUSES or (
        row.get("kind") == "playlist_item"
    ):
        raise ApiError(
            409,
            "job_not_retryable",
            "Only a failed or cancelled download can be retried.",
        )

    try:
        updated = await jobs.retry_job(db, job_id, profile.id)
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if updated is None:
        # The job settled between the read and the update; report its truth.
        raise ApiError(
            409,
            "job_not_retryable",
            "Only a failed or cancelled download can be retried.",
        )
    # Re-read so the response carries the item tally of a playlist job, which
    # RETURNING cannot compute.
    try:
        refreshed = await jobs.get_job(db, job_id, user_id=profile.id)
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    return DownloadJobOut.model_validate(refreshed or updated)


@router.delete("/api/downloads/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_download(
    job_id: UUID,
    profile: ProfileOut = Depends(require_approved),
    db: Database | None = Depends(get_db),
) -> Response:
    """Delete one of the caller's failed or cancelled jobs.

    The shared media cache is untouched: removing history is not removing a
    file other users may still hold.
    """
    if db is None:
        raise _unavailable()
    try:
        row = await jobs.get_job(db, job_id, user_id=profile.id)
    except ValueError as exc:
        raise _not_found() from exc
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if row is None:
        raise _not_found()
    if row.get("status") not in jobs.REMOVABLE_STATUSES:
        raise ApiError(
            409,
            "job_not_removable",
            "Only a failed or cancelled download can be deleted.",
        )

    try:
        deleted = await jobs.delete_job(db, job_id, profile.id)
    except DB_UNAVAILABLE as exc:
        raise _unavailable() from exc
    if not deleted:
        raise _not_found()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
