import type { DownloadFormat } from "../types/v2";
import { VIDEO_FORMATS } from "../lib/formats";
import Icon from "./Icon";
import Menu, { type MenuAction } from "./Menu";

interface FormatMenuProps {
  value: DownloadFormat;
  onChange: (value: DownloadFormat) => void;
  disabled?: boolean;
}

const triggerClassName =
  "inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-outline pl-3 pr-2 text-label-large text-on-surface transition-colors hover:bg-on-surface/8 active:bg-on-surface/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-[0.38]";

const VIDEO_LEVELS: Record<
  (typeof VIDEO_FORMATS)[number],
  { label: string; icon: string }
> = {
  min: { label: "Mínima", icon: "data_saver" },
  normal: { label: "Normal", icon: "hd" },
  max: { label: "Màxima", icon: "4k" },
};

/** Label for one profile. */
function optionLabel(format: DownloadFormat): string {
  if (format === "audio") return "Àudio (millor)";
  if (format === "mp3") return "MP3 320";
  if (format === "min" || format === "normal" || format === "max") {
    return VIDEO_LEVELS[format].label;
  }
  return "Màxima";
}

/**
 * Material 3 menu trigger showing the current quality and a dropdown arrow.
 *
 * The popup itself is the shared `Menu` portal, so focus, keyboard and
 * viewport handling match the `•••` action menus.
 */
export default function FormatMenu({
  value,
  onChange,
  disabled,
}: FormatMenuProps) {
  const actions: MenuAction[] = [
    ...VIDEO_FORMATS.map((format) => ({
      id: format,
      label: VIDEO_LEVELS[format].label,
      icon: VIDEO_LEVELS[format].icon,
      selected: value === format,
      onSelect: () => onChange(format),
    })),
    {
      id: "audio",
      label: optionLabel("audio"),
      icon: "music_note",
      selected: value === "audio",
      onSelect: () => onChange("audio"),
    },
    {
      id: "mp3",
      label: optionLabel("mp3"),
      icon: "music_note",
      selected: value === "mp3",
      onSelect: () => onChange("mp3"),
    },
  ];

  // A legacy per-height or `best` value has no menu row of its own; it reads
  // as the top level, which is what the backend resolves it to.
  const current =
    actions.find((action) => action.id === value)?.label ?? "Màxima";

  return (
    <Menu
      label={`Qualitat de descàrrega: ${current}`}
      actions={actions}
      disabled={disabled}
      triggerClassName={triggerClassName}
      trigger={
        <>
          <Icon name="tune" className="text-[18px] text-on-surface-variant" />
          <span className="whitespace-nowrap">{current}</span>
          <Icon
            name="arrow_drop_down"
            className="text-[20px] text-on-surface-variant"
          />
        </>
      }
    />
  );
}
