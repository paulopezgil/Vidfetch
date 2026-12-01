import { useState } from "react";
import { useI18n } from "../i18n";
import ErrorBanner from "./ErrorBanner";
import SearchBar from "./SearchBar";

interface UrlInputProps {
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

export default function UrlInput({ onFetch, loading, error }: UrlInputProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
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
          setValue(next);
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
