import { useI18n } from "../i18n";
import { getTransfer } from "../downloads/transfers";
import {
  offlineMediaError,
  quotaExceededMessage,
  saveOfflineMedia,
  useOfflineMedia,
} from "../offline/media";
import type { MenuAction } from "./Menu";
import { useToast } from "./Toast";

/**
 * The "available offline" entry for a row menu.
 *
 * Offline availability is a local Cache Storage copy rather than a server flag,
 * so it cannot be shown as static metadata: the action reports the cached state
 * through its label and leading icon (`check_circle` once copied) and surfaces a
 * failed copy through a toast, exactly like the standalone `OfflineButton` it
 * replaces in the compact rows. It deliberately leaves `selected` unset: the
 * trailing checkmark `Menu` draws for radio items is redundant next to the
 * "available offline" label and only costs width.
 */
export function useOfflineMenuAction(
  assetId: string | null | undefined,
  title: string | undefined,
  kind: "audio" | "video",
): MenuAction | null {
  const status = useOfflineMedia();
  const toast = useToast();
  const { t } = useI18n();

  if (!assetId) return null;

  const saved = status.saved.has(assetId);
  const saving = status.saving.has(assetId);
  const action =
    kind === "video" ? t("offline.actionWatch") : t("offline.actionListen");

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

  return {
    id: "offline",
    label: saved ? t("offline.available") : t("offline.saveAction", { action }),
    icon: saved ? "check_circle" : "cloud_download",
    onSelect: () => void handleSave(),
  };
}
