import { useState } from "react";
import { Link } from "react-router-dom";
import type { DownloadJob, PlaylistItemV2 } from "../types/v2";
import { isActiveJob } from "../types/v2";
import { formatBytes, formatEta, formatSpeed } from "../lib";
import { formatLabel } from "../lib/formats";
import { jobItemNoun, playlistTally } from "../lib/jobs";
import { useI18n } from "../i18n";
import Card from "./Card";
import StatusChip from "./StatusChip";
import ProgressBar from "./ProgressBar";
import Spinner from "./Spinner";
import Icon from "./Icon";
import Button from "./Button";
import PlaylistJobItems, { type PlaylistItemsLoader } from "./PlaylistJobItems";

interface JobCardProps {
  job: DownloadJob;
  /** Omit to render the card without a cancel affordance. */
  onCancel?: (jobId: string) => void | Promise<void>;
  /** Omit to render a failed card without a retry affordance. */
  onRetry?: (jobId: string) => void | Promise<void>;
  /** Omit to render a failed card without a delete affordance. */
  onDelete?: (jobId: string) => void | Promise<void>;
  /** Retry one failed item of a playlist job; enables the item list. */
  onRetryItem?: (item: PlaylistItemV2) => void | Promise<void>;
  /** Injection point for the item list; tests use it to stay offline. */
  loadItems?: PlaylistItemsLoader;
}

const indeterminateStatuses = new Set(["queued", "resolving"]);

/** Tally chip colours: green when complete, amber while anything is missing. */
const tallyClasses: Record<string, string> = {
  complete: "bg-success-container text-on-success-container",
  partial: "bg-warning-container text-on-warning-container",
  pending: "bg-surface-container-highest text-on-surface-variant",
};

/** Material 3 card for one v2 download job. */
export default function JobCard({
  job,
  onCancel,
  onRetry,
  onDelete,
  onRetryItem,
  loadItems,
}: JobCardProps) {
  const { t } = useI18n();
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const active = isActiveJob(job.status);
  const isPlaylistItem = job.kind === "playlist_item";
  const isPlaylist = job.kind === "playlist";
  const itemCount = job.item_count || (isPlaylist ? 0 : 1);
  const showItemProgress = isPlaylist && itemCount > 1;
  // The music profile produces songs, so an audio job is never "video 3 of
  // 12". Video-quality jobs keep the video wording.
  const isSong = jobItemNoun(job) === "song";
  // Only a playlist, or a per-song child job that already reports a position,
  // has one. A child job never gets here without a count: they are inserted
  // terminal, so the card only ever renders them as history.
  const showItemPosition =
    (isPlaylist && itemCount > 1) ||
    (isPlaylistItem &&
      itemCount > 0 &&
      (job.item_index > 0 || Boolean(job.current_item_title)));
  const itemLabel = showItemPosition
    ? t(isSong ? "job.songOf" : "job.videoOf", {
        index: Math.max(job.item_index, 1),
        total: itemCount,
      })
    : "";
  const countKey = isSong
    ? itemCount === 1
      ? "info.songCountOne"
      : "info.songCountMany"
    : itemCount === 1
      ? "info.videoCountOne"
      : "info.videoCountMany";
  const playlistCount =
    isPlaylist && itemCount > 0 ? t(countKey, { count: itemCount }) : "";
  const tally = playlistTally(job);
  // Only a finished playlist has a stable item list to open: while one is
  // running its rows change under the list.
  const canOpenItems =
    isPlaylist && Boolean(job.playlist_id) && !active && Boolean(onRetryItem);
  const waiting =
    indeterminateStatuses.has(job.status) && job.progress === 0;
  const progressStatus = job.status === "ready" ? "completed" : job.status;
  const title = job.title || t("job.untitled");

  const handleCancel = async () => {
    if (!onCancel || cancelling) return;
    setCancelling(true);
    try {
      await onCancel(job.id);
    } finally {
      setCancelling(false);
    }
  };

  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await onRetry(job.id);
    } finally {
      setRetrying(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(job.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card variant="outlined" className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {isPlaylist && job.playlist_id ? (
            <Link
              to={`/imported/${job.playlist_id}`}
              className="block truncate text-title-small text-on-surface hover:underline"
              title={t("job.openPlaylist")}
            >
              {title}
            </Link>
          ) : (
            <p className="truncate text-title-small text-on-surface">{title}</p>
          )}
          <p className="mt-0.5 text-body-small text-on-surface-variant">
            {isPlaylist
              ? t("job.playlistPrefix")
              : isPlaylistItem
                ? t("job.playlistItemPrefix")
                : ""}
            {formatLabel(job.format_selector)}
            {playlistCount ? ` · ${playlistCount}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isPlaylist && tally.total > 0 ? (
            <span
              className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-label-medium ${tallyClasses[tally.state]}`}
              title={t("job.playlistTallyAria", {
                ready: tally.ready,
                total: tally.total,
              })}
            >
              <Icon
                name={tally.state === "complete" ? "check_circle" : "warning"}
                className="text-[16px]"
              />
              <span className="tabular-nums">
                {t("job.playlistTally", {
                  ready: tally.ready,
                  total: tally.total,
                })}
              </span>
            </span>
          ) : null}
          <StatusChip status={job.status} />
          {active && onCancel ? (
            <Button
              variant="text"
              size="sm"
              onClick={handleCancel}
              disabled={cancelling}
              aria-label={t("job.cancelAria", { title })}
            >
              {cancelling ? (
                <Spinner className="text-[18px]" />
              ) : (
                <Icon name="cancel" className="text-[18px]" />
              )}
              <span className="hidden sm:inline">
                {cancelling ? t("job.cancelling") : t("job.cancel")}
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {itemLabel && active ? (
        <p className="mt-2 text-body-small text-on-surface-variant">
          {itemLabel}
          {job.current_item_title ? ` — ${job.current_item_title}` : ""}
        </p>
      ) : null}

      {job.status === "downloading" || job.status === "processing" ? (
        <p className="mt-2 text-body-small text-on-surface-variant">
          {t("job.preparing")}
        </p>
      ) : null}

      <div className="mt-3">
        <ProgressBar
          value={job.progress}
          status={progressStatus}
          indeterminate={waiting}
          label={t("job.progressAria", { title })}
        />
      </div>

      {showItemProgress &&
      job.status === "downloading" &&
      job.current_item_progress > 0 ? (
        <div className="mt-2">
          <ProgressBar
            value={job.current_item_progress}
            label={t(isSong ? "job.songProgressAria" : "job.itemProgressAria", {
              index: Math.max(job.item_index, 1),
            })}
          />
        </div>
      ) : null}

      {job.status === "downloading" ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-label-medium text-on-surface-variant">
          <span className="tabular-nums">{job.progress.toFixed(0)}%</span>
          <span className="tabular-nums">
            {formatBytes(job.downloaded_bytes)}
            {job.total_bytes ? ` / ${formatBytes(job.total_bytes)}` : ""}
          </span>
          {job.speed > 0 ? (
            <span className="tabular-nums">{formatSpeed(job.speed)}</span>
          ) : null}
          {job.eta_seconds != null && job.eta_seconds > 0 ? (
            <span className="tabular-nums">
              {t("job.etaRemaining", { eta: formatEta(job.eta_seconds) })}
            </span>
          ) : null}
        </div>
      ) : null}

      {canOpenItems ? (
        <div className="mt-2">
          <Button
            variant="text"
            size="sm"
            onClick={() => setItemsOpen((open) => !open)}
            aria-expanded={itemsOpen}
          >
            <Icon
              name={itemsOpen ? "expand_less" : "expand_more"}
              className="text-[18px]"
            />
            {itemsOpen ? t("job.hideItems") : t("job.showItems")}
          </Button>
          {itemsOpen ? (
            <PlaylistJobItems
              playlistId={job.playlist_id}
              onRetryItem={onRetryItem}
              loadItems={loadItems}
            />
          ) : null}
        </div>
      ) : null}

      {job.status === "failed" || job.status === "cancelled" ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-body-small text-on-surface-variant">
            {job.status === "cancelled"
              ? t("job.cancelledHint")
              : job.error || t("job.failed")}
          </p>
          {onRetry || onDelete ? (
            <div className="flex shrink-0 items-center gap-1">
              {onRetry ? (
                <Button
                  variant="text"
                  size="sm"
                  onClick={handleRetry}
                  disabled={retrying || deleting}
                  aria-label={
                    retrying
                      ? t("job.retrying")
                      : t("job.retryAria", { title })
                  }
                >
                  {retrying ? (
                    <Spinner className="text-[18px]" />
                  ) : (
                    <Icon name="refresh" className="text-[18px]" />
                  )}
                  <span className="hidden sm:inline">
                    {retrying ? t("job.retrying") : t("common.retry")}
                  </span>
                </Button>
              ) : null}
              {onDelete ? (
                <Button
                  variant="text"
                  size="sm"
                  onClick={handleDelete}
                  disabled={retrying || deleting}
                  aria-label={
                    deleting
                      ? t("job.deleting")
                      : t("job.deleteAria", { title })
                  }
                >
                  {deleting ? (
                    <Spinner className="text-[18px]" />
                  ) : (
                    <Icon name="delete" className="text-[18px]" />
                  )}
                  <span className="hidden sm:inline">
                    {deleting ? t("job.deleting") : t("common.delete")}
                  </span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
