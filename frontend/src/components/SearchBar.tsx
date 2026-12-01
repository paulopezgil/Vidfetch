import type { FormEvent } from "react";
import { useI18n } from "../i18n";
import Icon from "./Icon";
import IconButton from "./IconButton";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  label: string;
  submitLabel?: string;
  submitIcon?: string;
  /** Mirror a directional submit icon in RTL (e.g. `arrow_forward`). */
  mirrorSubmitIcon?: boolean;
  loading?: boolean;
  error?: boolean;
  describedBy?: string;
  className?: string;
  /** Focus the field as soon as it mounts, e.g. a disclosed search overlay. */
  autoFocus?: boolean;
}

/** Material 3 search bar with a trailing submit action. */
export default function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  label,
  submitLabel,
  submitIcon = "arrow_forward",
  mirrorSubmitIcon = true,
  loading = false,
  error = false,
  describedBy,
  className = "",
  autoFocus = false,
}: SearchBarProps) {
  const { t } = useI18n();
  const resolvedSubmitLabel = submitLabel ?? t("search.submit");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit?.();
  }

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      className={`flex h-14 items-center gap-2 rounded-full bg-surface-container-high ps-4 pe-1.5 focus-within:ring-2 focus-within:ring-primary ${className}`}
    >
      <Icon name="search" className="text-[24px] shrink-0 text-on-surface-variant" />
      <input
        type="text"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={error}
        aria-describedby={describedBy}
        className="h-full min-w-0 flex-1 bg-transparent text-body-large text-on-surface placeholder:text-on-surface-variant focus:outline-none"
      />
      <IconButton
        type="submit"
        variant="filled"
        label={resolvedSubmitLabel}
        disabled={loading}
      >
        <Icon
          name={loading ? "progress_activity" : submitIcon}
          className={`text-[24px] ${loading ? "animate-spin" : ""} ${
            !loading && mirrorSubmitIcon ? "rtl:-scale-x-100" : ""
          }`}
        />
      </IconButton>
    </form>
  );
}
