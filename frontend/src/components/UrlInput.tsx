import { useState } from "react";
import { useI18n } from "../i18n";
import ErrorBanner from "./ErrorBanner";
import SearchBar from "./SearchBar";

interface UrlInputProps {
  /** The URL to show. The field keeps no copy, so clearing it clears the field. */
  value: string;
  onChange: (value: string) => void;
  onFetch: (url: string) => void;
  loading: boolean;
  error: string | null;
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * URL field with the paste-and-fetch affordance.
 *
 * The text is owned by the page (`value`/`onChange`) rather than by the field:
 * once a download starts the page clears its URL, and a field with its own copy
 * of the text would keep showing the URL that had just finished downloading.
 */
export default function UrlInput({
  value,
  onChange,
  onFetch,
  loading,
  error,
}: UrlInputProps) {
  const { t } = useI18n();
  const [localError, setLocalError] = useState<string | null>(null);

  function submit() {
    const url = value.trim();
    if (!url) {
      setLocalError(t("url.required"));
      return;
    }
    if (!isValidUrl(url)) {
      setLocalError(t("url.invalid"));
      return;
    }
    setLocalError(null);
    onFetch(url);
  }

  const shownError = localError ?? error;

  return (
    <div className="space-y-3">
      <SearchBar
        value={value}
        onChange={(next) => {
          onChange(next);
          if (localError) setLocalError(null);
        }}
        onSubmit={submit}
        loading={loading}
        error={Boolean(shownError)}
        describedBy={shownError ? "url-error" : undefined}
        label={t("url.label")}
        placeholder={t("url.placeholder")}
        submitLabel={t("url.submit")}
      />
      {shownError ? <ErrorBanner id="url-error" message={shownError} /> : null}
    </div>
  );
}
