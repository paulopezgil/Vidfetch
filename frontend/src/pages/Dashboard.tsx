import { useCallback, useMemo, useState } from "react";
import type { FormatName, InfoResult, OperationType } from "../types";
import type { DownloadJob, MediaInfo } from "../types/v2";
import { getInfo } from "../lib/api";
import UrlInput from "../components/UrlInput";
import InfoPreview from "../components/InfoPreview";
import PlatformBadges from "../components/PlatformBadges";
import JobCard from "../components/JobCard";
import EmptyState from "../components/EmptyState";
import Spinner from "../components/Spinner";
import TransferPanel from "../components/TransferPanel";
import { useToast } from "../components/Toast";
import { useDownloads } from "../downloads/DownloadsProvider";
import { useI18n } from "../i18n";

/** Show finished jobs for this long after they reach a terminal state. */
const RECENT_WINDOW_MS = 10 * 60 * 1000;

function isRecentJob(job: DownloadJob): boolean {
  const stamp = job.completed_at ?? job.updated_at;
  const time = Date.parse(stamp);
  return Number.isFinite(time) && Date.now() - time < RECENT_WINDOW_MS;
}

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
  const { activeJobs, finishedJobs, createJob, cancelJob } = useDownloads();
  const [info, setInfo] = useState<InfoResult | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [submittedUrl, setSubmittedUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const recentFinished = useMemo(
    () =>
      finishedJobs
        .filter((job) => job.status === "ready")
        .filter(isRecentJob)
        .slice(0, 3),
    [finishedJobs],
  );

  // Failed downloads are surfaced in their own section only, never mixed into
  // the finished list or the library. Polling already returns them.
  const failedJobs = useMemo(
    () => finishedJobs.filter((job) => job.status === "failed"),
    [finishedJobs],
  );

  const handleFetch = useCallback(async (url: string) => {
    setInfoLoading(true);
    setInfoError(null);
    setInfo(null);
    setSubmittedUrl(url);
    try {
      const result = await getInfo(url);
      setInfo(toInfoResult(result));
    } catch (e) {
      setInfoError(
        e instanceof Error ? e.message : t("dashboard.infoFailed"),
      );
    } finally {
      setInfoLoading(false);
    }
  }, [t]);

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
        // instead of leaving the user on the media card. A failed create keeps
        // the preview so it can be retried.
        setInfo(null);
        setInfoError(null);
        setSubmittedUrl("");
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

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <UrlInput onFetch={handleFetch} loading={infoLoading} error={infoError} />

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
            {activeJobs.map((job) => (
              <JobCard key={job.id} job={job} onCancel={handleCancel} />
            ))}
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
            {failedJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        </section>
      ) : null}

      {recentFinished.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-title-medium text-on-surface">
            {t("dashboard.recentlyFinished")}
          </h2>
          <div className="space-y-3">
            {recentFinished.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
