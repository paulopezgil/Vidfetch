import type { DownloadFormat } from "../types/v2";
import { VIDEO_FORMATS } from "../lib/formats";
import Icon from "./Icon";
import Menu, { type MenuAction } from "./Menu";

interface FormatMenuProps {
  value: DownloadFormat;
  onChange: (value: DownloadFormat) => void;
  disabled?: boolean;
  /**
   * The source carries audio only, so music is the single profile and the
   * menu is replaced by a static chip: there is nothing to choose.
   */
  audioOnly?: boolean;
}

const triggerClassName =
  "inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-outline pl-3 pr-2 text-label-large text-on-surface transition-colors hover:bg-on-surface/8 active:bg-on-surface/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-[0.38]";

const staticChipClassName =
  "inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-outline px-3 text-label-large text-on-surface";

/** The single music profile; MP3 320 is also the audio-only default. */
const MUSIC_LABEL = "Música (MP3 320)";

const VIDEO_LEVELS: Record<
  (typeof VIDEO_FORMATS)[number],
  { label: string; icon: string }
> = {
  min: { label: "Mínima", icon: "data_saver" },
  normal: { label: "Normal", icon: "hd" },
  max: { label: "Màxima", icon: "4k" },
};

/** The quality rows offered for a video source: three levels plus music. */
export function qualityActions(
  value: DownloadFormat,
  onChange: (value: DownloadFormat) => void,
): MenuAction[] {
  return [
    ...VIDEO_FORMATS.map((format) => ({
      id: format,
      label: VIDEO_LEVELS[format].label,
      icon: VIDEO_LEVELS[format].icon,
      selected: value === format,
      onSelect: () => onChange(format),
    })),
    {
      id: "mp3",
      label: MUSIC_LABEL,
      icon: "music_note",
      // A stored legacy `audio` selector reads as the music profile.
      selected: value === "mp3" || value === "audio",
      onSelect: () => onChange("mp3"),
    },
  ];
}

/**
 * Material 3 menu trigger showing the current quality and a dropdown arrow.
 *
 * The popup itself is the shared `Menu` portal, so focus, keyboard and
 * viewport handling match the `•••` action menus. Video sources offer the
 * three levels plus the single music profile; audio-only sources render a
 * static chip because music is their only possible output.
 */
export default function FormatMenu({
  value,
  onChange,
  disabled,
  audioOnly = false,
}: FormatMenuProps) {
  if (audioOnly) {
    return (
      <span
        className={staticChipClassName}
        aria-label={`Qualitat de descàrrega: ${MUSIC_LABEL}`}
      >
        <Icon name="music_note" className="text-[18px] text-on-surface-variant" />
        <span className="whitespace-nowrap">{MUSIC_LABEL}</span>
      </span>
    );
  }

  const actions = qualityActions(value, onChange);

  // A legacy per-height or `best` value has no menu row of its own; it reads
  // as the top level, which is what the backend resolves it to. Legacy
  // `audio` selectors read as the music profile instead of falling through.
  const current =
    value === "audio"
      ? MUSIC_LABEL
      : (actions.find((action) => action.id === value)?.label ?? "Màxima");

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
