import { STATUS_LABELS } from "../lib";
import { useI18n } from "../i18n";
import Icon from "./Icon";

const active = new Set([
  "queued",
  "resolving",
  "fetching information",
  "downloading",
  "processing",
]);

const styles: Record<string, string> = {
  queued: "bg-surface-container-highest text-on-surface-variant",
  resolving: "bg-primary-container text-on-primary-container",
  "fetching information": "bg-primary-container text-on-primary-container",
  downloading: "bg-primary-container text-on-primary-container",
  processing: "bg-primary-container text-on-primary-container",
  ready: "bg-success-container text-on-success-container",
  partial: "bg-warning-container text-on-warning-container",
  completed: "bg-success-container text-on-success-container",
  failed: "bg-error-container text-on-error-container",
  cancelled: "bg-surface-container-highest text-on-surface-variant",
  pending: "bg-surface-container-highest text-on-surface-variant",
  downloaded: "bg-success-container text-on-success-container",
  missing: "bg-warning-container text-on-warning-container",
};

const icons: Record<string, string> = {
  queued: "schedule",
  resolving: "sync",
  "fetching information": "sync",
  downloading: "hourglass_top",
  processing: "sync",
  ready: "check_circle",
  partial: "warning",
  completed: "check_circle",
  failed: "error",
  cancelled: "cancel",
  pending: "radio_button_unchecked",
  downloaded: "check_circle",
  missing: "warning",
};

/** Status is communicated with an icon and label, never color alone. */
export default function StatusChip({ status }: { status: string }) {
  const { t } = useI18n();
  const style = styles[status] ?? "bg-surface-container-highest text-on-surface-variant";
  const icon = icons[status] ?? "circle";
  const labelKey = STATUS_LABELS[status];
  const label = labelKey ? t(labelKey) : t("status.unknown");
  const pulse = active.has(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-label-medium ${style}`}
    >
      <Icon
        name={icon}
        className={`text-[16px] ${pulse ? "animate-pulse" : ""}`}
      />
      {label}
    </span>
  );
}
