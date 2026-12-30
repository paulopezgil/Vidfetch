import { useCallback, useMemo, useState } from "react";
import { useI18n } from "../i18n";
import Icon from "./Icon";
import Button from "./Button";
import Spinner from "./Spinner";
import { useToast } from "./Toast";
import { saveOfflineMedia, useOfflineMedia } from "../offline/media";
import {
  offlineBatch,
  offlineBatchTargets,
  type OfflineBatchItem,
} from "../offline/batch";

interface OfflineAllButtonProps {
  /** The collection's rows; rows without an asset are ignored. */
  items: readonly OfflineBatchItem[];
  /** Injected for tests: a save that resolves false counts as a failure. */
  save?: (item: OfflineBatchItem) => Promise<boolean>;
  /** Injected for tests and previews; defaults to the live media cache. */
  savedAssets?: ReadonlySet<string>;
  className?: string;
}

/**
 * One action that copies a whole playlist or album into the local media cache.
 *
 * Every copy goes through the shared transfer queue, so at most two run at once
 * and the transfers panel shows their real progress; cancelling one there is
 * respected (`saveOfflineMedia` resolves false for a cancelled transfer, which
 * is not counted as a failure). The button reads as a running tally, and as a
 * plain "available offline" once every item is cached.
 */
export default function OfflineAllButton({
  items,
  save = (item) =>
    saveOfflineMedia(item.assetId ?? "", {
      title: item.title,
      kind: item.kind,
    }),
  savedAssets,
  className = "",
}: OfflineAllButtonProps) {
  const status = useOfflineMedia();
  const saved = savedAssets ?? status.saved;
  const toast = useToast();
  const { t } = useI18n();
  const [running, setRunning] = useState(false);

  const plan = useMemo(() => offlineBatch(items, saved), [items, saved]);
  const targets = useMemo(
    () => offlineBatchTargets(items, saved),
    [items, saved],
  );

  const handleSaveAll = useCallback(async () => {
    if (running || targets.length === 0) return;
    setRunning(true);
    try {
      // Enqueue every copy at once: the queue is what limits concurrency.
      const results = await Promise.all(
        targets.map((item) => save(item).catch(() => false)),
      );
      const failed = results.filter((ok) => !ok).length;
      if (failed > 0) {
        toast(
          failed === 1
            ? t("offline.allFailedOne")
            : t("offline.allFailedMany", { count: failed }),
          "error",
        );
        return;
      }
      const saved = results.length;
      toast(
        saved === 1
          ? t("offline.allFinishedOne")
          : t("offline.allFinishedMany", { count: saved }),
        "success",
      );
    } finally {
      setRunning(false);
    }
  }, [running, save, t, targets, toast]);

  if (plan.total === 0) return null;

  if (plan.pending === 0) {
    return (
      <span
        role="status"
        className={`inline-flex h-8 select-none items-center gap-2 rounded-full bg-secondary-container px-4 text-label-large text-on-secondary-container ${className}`}
      >
        <Icon name="check_circle" filled className="text-[18px]" />
        {t("offline.allDone")}
      </span>
    );
  }

  return (
    <Button
      variant="outlined"
      onClick={() => void handleSaveAll()}
      disabled={running}
      aria-label={t("offline.allAria", {
        count: plan.pending,
      })}
      className={className}
    >
      {running ? (
        <Spinner className="text-[18px]" />
      ) : (
        <Icon name="cloud_download" className="text-[18px]" />
      )}
      <span>
        {running
          ? t("offline.allRunning", {
              saved: plan.saved,
              total: plan.total,
            })
          : plan.saved > 0
            ? t("offline.allPartial", {
                saved: plan.saved,
                total: plan.total,
              })
            : t("offline.allAction")}
      </span>
    </Button>
  );
}
