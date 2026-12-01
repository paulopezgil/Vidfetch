import { formatBytes, formatSpeed } from "../lib";
import { useTransfer, type TransferDestination } from "../downloads/transfers";
import { useI18n } from "../i18n";
import ProgressBar from "./ProgressBar";

interface TransferProgressInlineProps {
  assetId: string;
  /** Defaults to the device save action rows expose. */
  destination?: TransferDestination;
}

/**
 * Compact progress line for one row's own transfer.
 *
 * Used under library/playlist/album rows after "Descarrega el fitxer" starts a
 * device save, so the row shows the chunked transfer instead of an
 * indeterminate state. It renders nothing when that asset is not transferring.
 */
export default function TransferProgressInline({
  assetId,
  destination = "device",
}: TransferProgressInlineProps) {
  const { t } = useI18n();
  const item = useTransfer(assetId, destination);

  if (
    !item ||
    (item.status !== "queued" &&
      item.status !== "downloading" &&
      item.status !== "failed")
  ) {
    return null;
  }

  const percent =
    item.total !== null && item.total > 0
      ? Math.min(100, Math.round((item.received / item.total) * 100))
      : null;

  const label =
    item.status === "queued"
      ? t("transfers.inlineQueued")
      : item.status === "failed"
        ? (item.error ?? t("transfers.failedSend"))
        : percent !== null
          ? `${percent} % · ${t("transfers.bytesOf", {
              received: formatBytes(item.received),
              total: formatBytes(item.total ?? item.received),
            })}${
              formatSpeed(item.speed) ? ` · ${formatSpeed(item.speed)}` : ""
            }`
          : t("transfers.inlineSending", {
              bytes: formatBytes(item.received),
            });

  return (
    <div className="w-full space-y-1" aria-live="polite">
      <ProgressBar
        value={percent ?? 0}
        indeterminate={item.status === "downloading" && percent === null}
        status={item.status === "failed" ? "failed" : undefined}
        label={t("transfers.progressAria", { title: item.title })}
      />
      <p
        className={`text-label-small ${
          item.status === "failed" ? "text-error" : "text-on-surface-variant"
        }`}
      >
        {label}
      </p>
    </div>
  );
}
