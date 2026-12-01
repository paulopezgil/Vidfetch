import { useI18n } from "../i18n";
import Icon from "./Icon";
import IconButton from "./IconButton";
import Spinner from "./Spinner";
import { useToast } from "./Toast";
import { getTransfer, useTransfer } from "../downloads/transfers";
import {
  offlineMediaError,
  quotaExceededMessage,
  saveOfflineMedia,
  useOfflineMedia,
} from "../offline/media";

interface OfflineButtonProps {
  /** The asset whose local copy this control manages. */
  assetId: string | null | undefined;
  /** Track title used in failure messages. */
  title?: string;
  /** Adjusts the action wording; both kinds are cached locally. */
  kind?: "audio" | "video";
  size?: "sm" | "md";
  className?: string;
}

const sizeClasses: Record<"sm" | "md", string> = {
  sm: "h-10 w-10",
  md: "h-12 w-12",
};

/**
 * One offline-state control per song or video.
 *
 * - cloud icon: the media lives on the server only; tap to copy it locally.
 * - spinner: a copy is being transferred; the control is not interactive.
 * - filled check: the media is available offline. Saved media is permanent, so
 *   this state is a non-interactive status indicator, not a button.
 *
 * The compact indicator uses the same tonal icon-button container as the save
 * action, but it is a `<span role="img">` with an accessible name: there is no
 * click handler and no keyboard stop. Dark and light schemes both use the
 * tonal container roles; the state is carried by icon shape, not color alone.
 */
export default function OfflineButton({
  assetId,
  title,
  kind = "audio",
  size = "sm",
  className = "",
}: OfflineButtonProps) {
  const status = useOfflineMedia();
  const transfer = useTransfer(assetId, "offline");
  const toast = useToast();
  const { t } = useI18n();

  if (!assetId) return null;

  const saved = status.saved.has(assetId);
  const saving = status.saving.has(assetId);
  const action =
    kind === "video" ? t("offline.actionWatch") : t("offline.actionListen");

  // Real per-file progress from the shared transfer queue, when known.
  const percent =
    transfer &&
    transfer.total !== null &&
    transfer.total > 0 &&
    (transfer.status === "downloading" || transfer.status === "queued")
      ? Math.min(100, Math.round((transfer.received / transfer.total) * 100))
      : null;

  async function handleSave() {
    if (!assetId || saving || saved) return;

    const copied = await saveOfflineMedia(assetId, { title, kind });
    if (copied) return;
    // A transfer the user cancelled from the dashboard is not a failure.
    if (getTransfer(assetId, "offline")?.status === "cancelled") return;

    const quotaMessage = offlineMediaError(assetId);
    if (quotaMessage === quotaExceededMessage()) {
      toast(quotaMessage, "error");
      return;
    }
    toast(
      title
        ? t("offline.saveFailedTitle", { title, action })
        : t("offline.saveFailedGeneric", { action }),
      "error",
    );
  }

  if (saved) {
    return (
      <span
        role="img"
        aria-label={t("offline.available")}
        title={t("offline.available")}
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container ${sizeClasses[size]} ${className}`}
      >
        <Icon name="check_circle" filled className="text-[20px]" />
      </span>
    );
  }

  if (saving) {
    const label =
      percent !== null
        ? t("offline.savingProgress", { percent })
        : t("offline.savingAction", { action });

    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container ${sizeClasses[size]} ${className}`}
      >
        <span className="flex flex-col items-center justify-center">
          <Spinner className={percent !== null ? "text-[15px]" : "text-[20px]"} />
          {percent !== null ? (
            <span className="text-[10px] leading-tight tabular-nums">
              {percent} %
            </span>
          ) : null}
        </span>
      </span>
    );
  }

  return (
    <IconButton
      variant="tonal"
      size={size}
      className={className}
      label={t("offline.saveAction", { action })}
      title={t("offline.saveAction", { action })}
      onClick={() => void handleSave()}
    >
      <Icon name="cloud_download" className="text-[20px]" />
    </IconButton>
  );
}
