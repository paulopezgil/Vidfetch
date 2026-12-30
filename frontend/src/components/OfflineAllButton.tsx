import { useCallback, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";
import Icon from "./Icon";
import Button from "./Button";
import Spinner from "./Spinner";
import { useToast } from "./Toast";
import { getTransfer } from "../downloads/transfers";
import {
  offlineMediaError,
  quotaExceededMessage,
  saveOfflineMedia,
  useOfflineMedia,
} from "../offline/media";
import {
  offlineBatch,
  offlineBatchTargets,
  runOfflineBatch,
  type OfflineBatchItem,
} from "../offline/batch";

/** The default copy: the shared media cache, through the transfer queue. */
function defaultSave(item: OfflineBatchItem): Promise<boolean> {
  return saveOfflineMedia(item.assetId ?? "", {
    title: item.title,
    kind: item.kind,
  });
}

/** True when this asset's failed copy was the device running out of space. */
function hitQuota(item: OfflineBatchItem): boolean {
  const assetId = item.assetId ?? "";
  return offlineMediaError(assetId) === quotaExceededMessage();
}

/** True when the user cancelled this copy from the transfers panel. */
function wasCancelled(item: OfflineBatchItem): boolean {
  return getTransfer(item.assetId ?? "", "offline")?.status === "cancelled";
}

interface OfflineAllButtonProps {
  /**
   * Every row of the collection, including the ones the server has not
   * downloaded yet: those are what make a collection only partly available.
   */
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
 * and the transfers panel shows their real progress. A copy the user cancels
 * there is reported as skipped, never as a failure, and a full disk stops the
 * run instead of downloading bodies that cannot be kept.
 */
export default function OfflineAllButton({
  items,
  save = defaultSave,
  savedAssets,
  className = "",
}: OfflineAllButtonProps) {
  const status = useOfflineMedia();
  const toast = useToast();
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  // A ref, not the state above: two clicks in the same tick must not both run.
  const inFlight = useRef(false);

  const saved = savedAssets ?? status.saved;
  const plan = useMemo(() => offlineBatch(items, saved), [items, saved]);
  const targets = useMemo(
    () => offlineBatchTargets(items, saved),
    [items, saved],
  );
  // A batch survives a route change (the queue is global), so a remount must
  // still read as running while any of its copies is still in flight.
  const busy =
    running || targets.some((item) => status.saving.has(item.assetId ?? ""));

  const handleSaveAll = useCallback(async () => {
    if (inFlight.current || targets.length === 0) return;
    inFlight.current = true;
    setRunning(true);
    try {
      const outcome = await runOfflineBatch(targets, save, {
        skipped: wasCancelled,
        abortOn: hitQuota,
      });
      if (outcome.aborted) {
        toast(t("offline.allQuota"), "error");
      } else if (outcome.failed > 0) {
        toast(
          outcome.failed === 1
            ? t("offline.allFailedOne")
            : t("offline.allFailedMany", { count: outcome.failed }),
          "error",
        );
      } else if (outcome.saved > 0) {
        toast(
          outcome.saved === 1
            ? t("offline.allFinishedOne")
            : t("offline.allFinishedMany", { count: outcome.saved }),
          "success",
        );
      }
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  }, [save, t, targets, toast]);

  // Nothing downloaded at all: there is no copy to make, so the control would
  // only be noise next to the download action.
  if (plan.total === 0) return null;

  // Everything that exists is cached, and nothing is missing: the whole
  // collection really is available offline.
  if (plan.pending === 0 && plan.missing === 0) {
    return (
      <Button
        variant="tonal"
        disabled
        aria-disabled="true"
        className={className}
      >
        <Icon name="check_circle" filled className="text-[18px]" />
        {t("offline.available")}
      </Button>
    );
  }

  // Everything downloaded is cached, but part of the collection is not
  // downloaded yet: say so instead of claiming the whole thing is offline.
  if (plan.pending === 0) {
    return (
      <Button
        variant="outlined"
        disabled
        aria-disabled="true"
        className={className}
      >
        <Icon name="cloud_off" className="text-[18px]" />
        {plan.missing === 1
          ? t("offline.allMissingOne")
          : t("offline.allMissingMany", { count: plan.missing })}
      </Button>
    );
  }

  return (
    <Button
      variant="outlined"
      onClick={() => void handleSaveAll()}
      disabled={busy}
      className={className}
    >
      {busy ? (
        <Spinner className="text-[18px]" />
      ) : (
        <Icon name="cloud_download" className="text-[18px]" />
      )}
      <span aria-live={busy ? "polite" : undefined}>
        {busy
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
