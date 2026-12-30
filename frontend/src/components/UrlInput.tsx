import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { isSearchableQuery, searchInputKind } from "../lib/search";
import ErrorBanner from "./ErrorBanner";
import SearchBar from "./SearchBar";

interface UrlInputProps {
  /** The text to show. The field keeps no copy, so clearing it clears the field. */
  value: string;
  onChange: (value: string) => void;
  /** A pasted link: resolve it and show the download preview. */
  onFetch: (url: string) => void;
  /** Anything else: run the YouTube search now, without the debounce. */
  onSearch: () => void;
  loading: boolean;
  error: string | null;
}

/**
 * The one smart field (#54): a link opens the link, anything else searches.
 *
 * The text is owned by the page (`value`/`onChange`) rather than by the field:
 * once a download starts the page clears its URL, and a field with its own copy
 * of the text would keep showing the URL that had just finished downloading.
 * There is no mode switch — the submit button's icon and label follow what the
 * field would do with the current text.
 */
export default function UrlInput({
  value,
  onChange,
  onFetch,
  onSearch,
  loading,
  error,
}: UrlInputProps) {
  const { t } = useI18n();
  const [localError, setLocalError] = useState<string | null>(null);
  const kind = searchInputKind(value);

  // The text can also change from outside the field (a restored ?q= search,
  // a cleared field after a download): any new text clears a stale error.
  useEffect(() => {
    setLocalError(null);
  }, [value]);

  function submit() {
    const text = value.trim();
    if (!text) {
      setLocalError(t("url.required"));
      return;
    }
    if (kind === "search" && !isSearchableQuery(text)) {
      setLocalError(t("search.tooShort"));
      return;
    }
    setLocalError(null);
    if (kind === "link") onFetch(text);
    else onSearch();
  }

  const shownError = localError ?? error;

  return (
    <div className="space-y-3">
      <SearchBar
        value={value}
        onChange={onChange}
        onSubmit={submit}
        loading={loading}
        error={Boolean(shownError)}
        describedBy={shownError ? "url-error" : undefined}
        label={t("search.fieldLabel")}
        placeholder={t("search.fieldLabel")}
        submitLabel={kind === "link" ? t("search.openLink") : t("search.submit")}
        submitIcon={kind === "link" ? "arrow_forward" : "search"}
        mirrorSubmitIcon={kind === "link"}
      />
      {shownError ? <ErrorBanner id="url-error" message={shownError} /> : null}
    </div>
  );
}
