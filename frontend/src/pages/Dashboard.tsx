import { useCallback, useMemo, useReducer, useState } from "react";
import type { FormatName, InfoResult, OperationType } from "../types";
import type { DownloadJob, MediaInfo, PlaylistItemV2 } from "../types/v2";
import { getInfo } from "../lib/api";
import {
  dashboardReducer,
  initialDashboardState,
} from "../lib/dashboardState";
import UrlInput from "../components/UrlInput";
import InfoPreview from "../components/InfoPreview";
import PlatformBadges from "../components/PlatformBadges";
import JobCard from "../components/JobCard";
import EmptyState from "../components/EmptyState";
import Spinner from "../components/Spinner";
import TransferPanel from "../components/TransferPanel";
import { useToast } from "../components/Toast";
import { useDownloads } from "../downloads/DownloadsProvider";
import { downloadListSections, isRetryableJob } from "../lib/jobs";
import { formatFromSelector } from "../lib/formats";
import { useI18n } from "../i18n";

/** Adapt the v2 `MediaInfo` payload to the shape `InfoPreview` renders. */
function toInfoResult(info: MediaInfo): InfoResult {
  return {
    type: info.type,
    id: info.id,
    title: info.title,
    channel: info.channel,
    thumbnail: info.thumbnail,
    duration: info.duration,
    formats: info.formats,
    video_count: info.video_count ?? info.item_count,
    entries: info.entries,
    ext: info.ext,
    webpage_url: info.webpage_url,
  };
}

/** Correlation key so the backend can deduplicate replayed create requests. */
function newIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `dl-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

export default function Dashboard() {
  const toast = useToast();
  const { t } = useI18n();
  const { activeJobs, finishedJobs, createJob, cancelJob, retryJob, deleteJob } =
    useDownloads();
  // The URL field and the preview are one piece of state: a started download
  // clears both, which is what returns the page to "paste a URL".
  const [{ url, submittedUrl, info, infoError }, dispatch] = useReducer(
    dashboardReducer,
    initialDashboardState,
  );
  const [infoLoading, setInfoLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // The two finished sections. Per-song child jobs are left out: the playlist
  // row already carries their state and progress, so a failed playlist must not
  // also read as its 40 failed songs.
  const { unsuccessful: failedJobs, recent: recentFinished } = useMemo(
    () => downloadListSections(finishedJobs),
    [finishedJobs],
  );

  const handleFetch = useCallback(
    async (url: string) => {
      setInfoLoading(true);
      dispatch({ type: "typing", url });
      try {
        const result = await getInfo(url);
        dispatch({ type: "preview", url, info: toInfoResult(result) });
      } catch (e) {
        dispatch({
          type: "previewFailed",
          url,
          message: e instanceof Error ? e.message : t("dashboard.infoFailed"),
        });
      } finally {
        setInfoLoading(false);
      }
    },
    [t],
  );

  const handleDownload = useCallback(
    async (opts: {
      operation_type: OperationType;
      format: FormatName;
      embed_subs: boolean;
    }) => {
      if (!submittedUrl) return;
      setSubmitting(true);
      try {
        await createJob({
          url: submittedUrl,
          kind: opts.operation_type === "playlist" ? "playlist" : "video",
          format: opts.format,
          embed_subs: opts.embed_subs,
          idempotency_key: newIdempotencyKey(),
        });
        toast(t("dashboard.downloadStarted"), "info");
        // The download is running: drop the resolved preview and its URL so
        // the page returns to "paste a URL" and the active-downloads section,
        // instead of leaving the user on the media card with the finished URL
        // still in the field. A failed create keeps the preview so it can be
        // retried.
        dispatch({ type: "downloadStarted" });
      } catch (e) {
        toast(
          e instanceof Error ? e.message : t("dashboard.downloadFailed"),
          "error",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [submittedUrl, createJob, toast, t],
  );

  const handleCancel = useCallback(
    async (jobId: string) => {
      try {
        await cancelJob(jobId);
      } catch (e) {
        toast(
          e instanceof Error ? e.message : t("dashboard.cancelFailed"),
          "error",
        );
      }
    },
    [cancelJob, toast, t],
  );

  const handleRetry = useCallback(
    async (jobId: string) => {
      try {
        await retryJob(jobId);
        toast(t("dashboard.retryStarted"), "info");
      } catch (e) {
        toast(
          e instanceof Error ? e.message : t("dashboard.retryFailed"),
          "error",
        );
      }
    },
    [retryJob, toast, t],
  );

  const handleDelete = useCallback(
    async (jobId: string) => {
      try {
        await deleteJob(jobId);
        toast(t("dashboard.deleted"), "info");
      } catch (e) {
        toast(
          e instanceof Error ? e.message : t("dashboard.deleteFailed"),
          "error",
        );
      }
    },
    [deleteJob, toast, t],
  );

  // A failed song of a finished playlist is retried as its own single-video
  // job, in the playlist's format: that is how the playlist page retries one
  // item, and the media cache deduplicates it either way.
  const handleRetryItem = useCallback(
    async (job: DownloadJob, item: PlaylistItemV2) => {
      if (!item.source_url) return;
      try {
        await createJob({
          url: item.source_url,
          kind: "video",
          format: formatFromSelector(job.format_selector),
        });
        toast(t("dashboard.downloadStarted"), "info");
      } catch (e) {
        toast(
          e instanceof Error ? e.message : t("dashboard.downloadFailed"),
          "error",
        );
      }
    },
    [createJob, toast, t],
  );

  /** One card with the actions its state allows. */
  const renderJob = (job: DownloadJob) => (
    <JobCard
      key={job.id}
      job={job}
      onCancel={handleCancel}
      onRetry={isRetryableJob(job) ? handleRetry : undefined}
      onDelete={isRetryableJob(job) ? handleDelete : undefined}
      onRetryItem={(item) => handleRetryItem(job, item)}
    />
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <UrlInput
        value={url}
        onChange={(next) => dispatch({ type: "typing", url: next })}
        onFetch={handleFetch}
        loading={infoLoading}
        error={infoError}
      />

      {infoLoading ? (
        <div className="flex items-center justify-center gap-3 py-10 text-body-medium text-on-surface-variant">
          <Spinner /> {t("dashboard.fetching")}
        </div>
      ) : info ? (
        <InfoPreview
          info={info}
          submitting={submitting}
          onDownload={handleDownload}
        />
      ) : !infoError ? (
        <EmptyState
          icon="link"
          title={t("dashboard.emptyTitle")}
          description={t("dashboard.emptyBody")}
        />
      ) : null}

      <TransferPanel />

      <section aria-labelledby="platforms-heading" className="space-y-2">
        <h2 id="platforms-heading" className="text-title-medium text-on-surface">
          {t("dashboard.platforms")}
        </h2>
        <PlatformBadges />
        <p className="text-body-small text-on-surface-variant">
          {t("dashboard.platformsHelp")}
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-title-medium text-on-surface">
          {t("dashboard.activeDownloads")}
        </h2>
        {activeJobs.length > 0 ? (
          <div className="space-y-3">
            {activeJobs.map(renderJob)}
          </div>
        ) : (
          <p className="text-body-medium text-on-surface-variant">
            {t("dashboard.noActive")}
          </p>
        )}
      </section>

      {failedJobs.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-title-medium text-on-surface">
            {t("dashboard.failedDownloads")}
          </h2>
          <div className="space-y-3">
            {failedJobs.map(renderJob)}
          </div>
        </section>
      ) : null}

      {recentFinished.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-title-medium text-on-surface">
            {t("dashboard.recentlyFinished")}
          </h2>
          <div className="space-y-3">
            {recentFinished.map(renderJob)}
          </div>
        </section>
      ) : null}
    </div>
  );
}
