import { formatBytes, formatSpeed } from "../lib";
import {
  cancelTransfer,
  dismissTransfer,
  retryTransfer,
  useTransfers,
  type TransferItem,
} from "../downloads/transfers";
import Card from "./Card";
import Icon from "./Icon";
import IconButton from "./IconButton";
import ProgressBar from "./ProgressBar";

/** Icon per media family, echoing the library rows. */
function iconFor(item: TransferItem): string {
  if (item.kind === "image") return "image";
  return item.kind === "audio" ? "music_note" : "movie";
}

/** Short state line under each row's progress bar. */
function statusText(item: TransferItem): string {
  switch (item.status) {
    case "queued":
      return "En cua";
    case "downloading": {
      const parts = [
        "S’està enviant el fitxer en lots…",
        item.total !== null && item.total > 0
          ? `${formatBytes(item.received)} de ${formatBytes(item.total)}`
          : formatBytes(item.received),
      ];
      const speed = formatSpeed(item.speed);
      if (speed) parts.push(speed);
      return parts.join(" · ");
    }
    case "done":
      return "Transferència completada";
    case "failed":
      return item.error ?? "No s’ha pogut enviar el fitxer.";
    case "cancelled":
      return "Transferència cancel·lada.";
    default:
      return "";
  }
}

function itemPercent(item: TransferItem): number | null {
  if (item.status === "done") return 100;
  if (item.total === null || item.total <= 0) return null;
  return Math.min(100, Math.round((item.received / item.total) * 100));
}

/**
 * Transfer queue card for Inici.
 *
 * Separate from "Descàrregues actives" on purpose: those are server jobs that
 * produce the shared file, while these are the chunked hand-off of a finished
 * file to this device. The panel only appears while something is queued,
 * running, failed or recently completed.
 */
export default function TransferPanel() {
  const { items, summary } = useTransfers();
  if (items.length === 0) return null;

  const active = summary.active > 0;
  const speed = formatSpeed(summary.speedBytesPerSecond);
  const totalLabel =
    summary.totalBytes > 0
      ? `${formatBytes(summary.receivedBytes)} de ${formatBytes(summary.totalBytes)}`
      : formatBytes(summary.receivedBytes);

  return (
    <Card variant="outlined" className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title-medium text-on-surface">
          Transferències al dispositiu
        </h2>
        <span className="text-label-medium tabular-nums text-on-surface-variant">
          {summary.completed}/{summary.total} fitxers · {summary.percent} %
        </span>
      </div>

      <div className="space-y-2">
        <ProgressBar
          value={summary.percent}
          label="Progrés de les transferències"
        />
        <p
          className="text-label-medium text-on-surface-variant"
          aria-live="polite"
        >
          {totalLabel}
          {speed ? ` · ${speed}` : null}
          {active ? " · S’està enviant el fitxer en lots…" : null}
        </p>
      </div>

      <ul className="space-y-2">
        {items.map((item) => {
          const percent = itemPercent(item);
          const transferring =
            item.status === "queued" || item.status === "downloading";
          return (
            <li
              key={item.id}
              className="space-y-2 rounded-md bg-surface-container p-3"
            >
              <div className="flex items-start gap-3">
                <Icon
                  name={iconFor(item)}
                  className="mt-0.5 shrink-0 text-[20px] text-on-surface-variant"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-medium text-on-surface">
                    {item.title}
                  </p>
                  <p className="text-label-small text-on-surface-variant">
                    {item.destination === "offline"
                      ? "Per a ús sense connexió"
                      : "Fitxer per al dispositiu"}
                    {percent !== null && item.status !== "done"
                      ? ` · ${percent} %`
                      : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {transferring ? (
                    <IconButton
                      size="sm"
                      label="Cancel·la la transferència"
                      onClick={() => cancelTransfer(item.id)}
                    >
                      <Icon name="close" className="text-[20px]" />
                    </IconButton>
                  ) : item.status === "failed" ||
                    item.status === "cancelled" ? (
                    <>
                      <IconButton
                        size="sm"
                        label="Reprèn"
                        title="Reprèn la transferència"
                        onClick={() => retryTransfer(item.id)}
                      >
                        <Icon name="refresh" className="text-[20px]" />
                      </IconButton>
                      <IconButton
                        size="sm"
                        label="Descarta la transferència"
                        onClick={() => dismissTransfer(item.id)}
                      >
                        <Icon name="delete" className="text-[20px]" />
                      </IconButton>
                    </>
                  ) : null}
                </div>
              </div>

              <ProgressBar
                value={percent ?? 0}
                indeterminate={
                  item.status === "downloading" && percent === null
                }
                status={
                  item.status === "failed"
                    ? "failed"
                    : item.status === "done"
                      ? "completed"
                      : undefined
                }
                label={`Progrés de la transferència de «${item.title}»`}
              />
              <p
                className={`text-label-small ${
                  item.status === "failed"
                    ? "text-error"
                    : "text-on-surface-variant"
                }`}
                aria-live="polite"
              >
                {statusText(item)}
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
