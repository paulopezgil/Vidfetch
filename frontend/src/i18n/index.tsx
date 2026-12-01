import {
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ca, type MessageKey } from "./locales/ca";
import { eu } from "./locales/eu";
import { ar } from "./locales/ar";

export type { MessageKey } from "./locales/ca";

/**
 * Tiny dependency-free i18n store.
 *
 * Key convention
 * --------------
 * Keys are flat dotted strings (`nav.home`, `settings.language`…) declared in
 * `locales/ca.ts`, which is the source of truth for `MessageKey`. Every other
 * catalog is typed against it, so a missing translation fails the build.
 *
 * `translate` vs `useI18n`
 * ------------------------
 * - Inside React components use `const { t } = useI18n()`. The hook subscribes
 *   to the store with `useSyncExternalStore`, so the component re-renders when
 *   the language changes.
 * - Outside React (date helpers, navigation lists) call `translate()`
 *   directly. It reads the same shared store and needs no hook.
 *
 * The choice is persisted in `localStorage` under `vidfetch.locale`. Selecting
 * a locale immediately updates `<html lang>` and `<html dir>` so CSS logical
 * properties and native widgets follow the new direction.
 */
export type Locale = "ca" | "eu" | "ar";

/** Literal string direction of a locale. */
export type Direction = "ltr" | "rtl";

export interface LocaleMeta {
  id: Locale;
  /** Native language name, shown untranslated in the language picker. */
  label: string;
  dir: Direction;
  /** BCP-47 tag for `Intl` date/number formatting. */
  intl: string;
}

/** Storage key shared with the Settings language picker. */
export const LOCALE_STORAGE_KEY = "vidfetch.locale";

export const DEFAULT_LOCALE: Locale = "ca";

const LOCALE_IDS: readonly Locale[] = ["ca", "eu", "ar"];

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  ca: { id: "ca", label: "Català", dir: "ltr", intl: "ca-ES" },
  eu: { id: "eu", label: "Euskara", dir: "ltr", intl: "eu-ES" },
  ar: { id: "ar", label: "العربية", dir: "rtl", intl: "ar" },
};

/** Ordered locales for pickers: Catalan (default), Basque, Arabic. */
export const LOCALES: readonly LocaleMeta[] = LOCALE_IDS.map(
  (id) => LOCALE_META[id],
);

const catalogs: Record<Locale, Record<MessageKey, string>> = { ca, eu, ar };

export type TranslationParams = Record<string, string | number>;

export function isLocale(value: unknown): value is Locale {
  return value === "ca" || value === "eu" || value === "ar";
}

function detectInitialLocale(): Locale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;

  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Storage blocked: fall through to the device languages.
  }

  const languages =
    typeof navigator !== "undefined" && navigator.languages?.length
      ? navigator.languages
      : typeof navigator !== "undefined" && navigator.language
        ? [navigator.language]
        : [];

  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "eu") return "eu";
    if (base === "ar") return "ar";
    if (base === "ca") return "ca";
  }
  return DEFAULT_LOCALE;
}

let currentLocale: Locale = detectInitialLocale();

const listeners = new Set<() => void>();

/** Current locale. Safe to call from non-React modules. */
export function getLocale(): Locale {
  return currentLocale;
}

/** BCP-47 tag of the active locale for `Intl` APIs. */
export function intlLocale(): string {
  return LOCALE_META[currentLocale].intl;
}

/** Direction of the active locale. */
export function localeDirection(): Direction {
  return LOCALE_META[currentLocale].dir;
}

/** Apply `lang` and `dir` to the document root (no-op outside the browser). */
function applyDocumentLocale(locale: Locale): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  document.documentElement.lang = locale;
  document.documentElement.dir = LOCALE_META[locale].dir;
}

function persistLocale(locale: Locale): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage blocked: the choice still applies for this tab.
  }
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Subscribe to locale changes (used by `useSyncExternalStore`). */
export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Select a locale: persist it, update `<html lang/dir>` and notify React
 * consumers synchronously. Also callable before React mounts.
 */
export function setLocale(next: Locale): void {
  if (!isLocale(next)) return;
  persistLocale(next);
  applyDocumentLocale(next);
  if (next === currentLocale) return;
  currentLocale = next;
  notify();
}

/**
 * Resolve a key against the active catalog.
 *
 * Fallback chain: active locale → Catalan → raw key. `{name}` placeholders are
 * replaced from `params`; unknown placeholders are left untouched so a typo is
 * visible instead of silently dropped.
 */
export function translate(
  key: MessageKey,
  params?: TranslationParams,
): string {
  const template =
    catalogs[currentLocale][key] ?? catalogs[DEFAULT_LOCALE][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export interface I18n {
  locale: Locale;
  /** `rtl` for Arabic, `ltr` otherwise. */
  dir: Direction;
  meta: LocaleMeta;
  /** Translate a key in the active locale. */
  t: (key: MessageKey, params?: TranslationParams) => string;
  /** Change the locale immediately (persists and updates the document). */
  setLocale: (next: Locale) => void;
}

/**
 * React binding for the locale store. Re-renders the caller when the language
 * changes; no context lookup is needed, so it also works in lazy chunks.
 */
export function useI18n(): I18n {
  const locale = useSyncExternalStore(
    subscribeLocale,
    getLocale,
    getLocale,
  );

  return useMemo<I18n>(
    () => ({
      locale,
      dir: LOCALE_META[locale].dir,
      meta: LOCALE_META[locale],
      t: translate,
      setLocale,
    }),
    [locale],
  );
}

/**
 * Mounts the i18n store at the top of the tree.
 *
 * The store itself lives outside React so `translate()` works before the
 * provider mounts; the effect re-applies the document attributes after any
 * render and keeps them correct through hydration.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale);

  useEffect(() => {
    applyDocumentLocale(locale);
  }, [locale]);

  return <>{children}</>;
}

// Apply the saved/detected locale before the first render.
applyDocumentLocale(currentLocale);
