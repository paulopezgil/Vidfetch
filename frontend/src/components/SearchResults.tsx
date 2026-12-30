import type { DownloadJob, SearchResult } from "../types/v2";
import { useI18n } from "../i18n";
import { formatDuration } from "../lib";
import {
  matchingJobForResult,
  type SearchState,
} from "../lib/search";
import Icon from "./Icon";
import IconButton from "./IconButton";
import Thumbnail from "./Thumbnail";

interface SearchResultsProps {
  state: SearchState;
  /** Active jobs, used for the "already downloading" chip. */
  jobs: readonly DownloadJob[];
  /** Open the result in the normal info-and-download flow. */
  onOpen: (result: SearchResult) => void;
  /** Open the YouTube preview dialog. */
  onPreview: (result: SearchResult) => void;
  /** Retry after the quiet retries were spent. */
  onRetry: () => void;
}

function SkeletonRows() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="flex animate-pulse items-center gap-3 rounded-xl bg-surface-container p-3"
        >
          <div className="aspect-video w-16 shrink-0 rounded-lg bg-surface-container-highest" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-3/4 rounded bg-surface-container-highest" />
            <div className="h-3 w-1/2 rounded bg-surface-container-highest" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultRow({
  result,
  job,
  onOpen,
  onPreview,
}: {
  result: SearchResult;
  job: DownloadJob | null;
  onOpen: (result: SearchResult) => void;
  onPreview: (result: SearchResult) => void;
}) {
  const { t } = useI18n();
  const title = result.title?.trim() || t("search.untitled");
  return (
    <li className="flex items-center gap-3 rounded-xl bg-surface-container p-3">
      <button
        type="button"
        onClick={() => onOpen(result)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Thumbnail
          src={result.thumbnail_url}
          icon="music_note"
          className="aspect-video w-16"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-medium text-on-surface">
            {title}
          </span>
          <span className="block truncate text-body-small text-on-surface-variant">
            {result.channel ?? ""}
            {result.channel && result.duration_seconds != null ? " · " : ""}
            {result.duration_seconds != null
              ? formatDuration(result.duration_seconds)
              : ""}
          </span>
          {job ? (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary-container px-2 py-0.5 text-label-small text-on-primary-container">
              <Icon name="download" className="text-[14px]" />
              {t("search.alreadyDownloading")}
            </span>
          ) : null}
        </span>
      </button>
      <IconButton
        variant="standard"
        label={t("search.previewAria", { title })}
        onClick={() => onPreview(result)}
      >
        <Icon name="play_arrow" className="text-[24px]" />
      </IconButton>
    </li>
  );
}

/**
 * The search results under the smart field.
 *
 * Failed searches stay quiet: while attempts remain only the skeletons (or the
 * previous results) show, and the single calm message appears once the retry
 * policy is spent. The live region announces the count once per finished
 * search, because it is driven by the completed state, not by the keystrokes.
 */
export default function SearchResults({
  state,
  jobs,
  onOpen,
  onPreview,
  onRetry,
}: SearchResultsProps) {
  const { t } = useI18n();
  if (state.status === "idle") return null;

  // The live region is driven by the completed state, not the keystrokes, so
  // it announces once per finished search. The query is part of the text so
  // two searches with the same count still produce a change (and a failure is
  // announced too, not just shown visually).
  const announcement =
    state.status === "results"
      ? `${
          state.items.length === 1
            ? t("search.resultCountOne")
            : t("search.resultCount", { count: state.items.length })
        } «${state.query}»`
      : state.status === "empty"
        ? t("search.empty", { query: state.query })
        : state.status === "gaveUp"
          ? t("search.gaveUp")
          : "";

  return (
    <section aria-label={t("search.fieldLabel")} className="space-y-3">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {state.status === "loading" && state.items.length === 0 ? (
        <SkeletonRows />
      ) : null}

      {state.items.length > 0 ? (
        <ul className="space-y-2">
          {state.items.map((result) => (
            <ResultRow
              key={result.video_id || result.webpage_url}
              result={result}
              job={matchingJobForResult(result, jobs)}
              onOpen={onOpen}
              onPreview={onPreview}
            />
          ))}
        </ul>
      ) : null}

      {state.status === "loading" && state.items.length > 0 ? (
        <p className="flex items-center gap-2 text-body-small text-on-surface-variant">
          <Icon
            name="progress_activity"
            className="animate-spin text-[18px]"
          />
          {t("search.loading")}
        </p>
      ) : null}

      {state.status === "empty" ? (
        <div className="rounded-xl bg-surface-container p-4 text-body-medium text-on-surface-variant">
          <p>{t("search.empty", { query: state.query })}</p>
          <p className="mt-1 text-body-small">{t("search.emptyHint")}</p>
        </div>
      ) : null}

      {state.status === "gaveUp" ? (
        <div className="space-y-3 rounded-xl bg-surface-container p-4">
          <p className="text-body-medium text-on-surface">
            {t("search.gaveUp")}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full bg-primary px-4 py-2 text-label-large text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {t("search.retry")}
          </button>
        </div>
      ) : null}
    </section>
  );
}
