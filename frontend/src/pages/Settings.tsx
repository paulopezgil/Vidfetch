import {
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { changePassword } from "../lib/api";
import Button from "../components/Button";
import Card from "../components/Card";
import Icon from "../components/Icon";
import IconButton from "../components/IconButton";
import SegmentedButton from "../components/SegmentedButton";
import Spinner from "../components/Spinner";
import TextField from "../components/TextField";
import { useToast } from "../components/Toast";
import { useTheme, type ThemeMode } from "../theme/ThemeProvider";
import { LOCALES, LOCALE_META, useI18n, type Locale } from "../i18n";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

interface PasswordFieldErrors {
  current?: string;
  next?: string;
  confirm?: string;
}

/**
 * Appearance, language and account-security preferences.
 *
 * Appearance is wired to the theme provider. The language radio group applies
 * the chosen locale immediately, persists it in `localStorage` and announces
 * the change in the newly selected language. The security form replaces a
 * password that may have been reset by an administrator.
 */
export default function Settings() {
  const { mode, resolvedTheme, setMode } = useTheme();
  const { t, locale, setLocale } = useI18n();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<PasswordFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const appearanceOptions = [
    { value: "system", label: t("settings.themeSystem"), icon: "brightness_auto" },
    { value: "light", label: t("settings.themeLight"), icon: "light_mode" },
    { value: "dark", label: t("settings.themeDark"), icon: "dark_mode" },
  ];

  function chooseLocale(next: Locale) {
    setLocale(next);
    // `t` reads the store at call time, so the toast is already in the new
    // language ("Idioma canviat a Euskara.", "تم تغيير اللغة إلى …").
    toast(t("settings.languageChanged", { language: LOCALE_META[next].label }));
  }

  function handleLanguageKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();

    let nextIndex = index;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = LOCALES.length - 1;
    } else {
      const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
      nextIndex = (index + (forward ? 1 : -1) + LOCALES.length) % LOCALES.length;
    }
    const next = LOCALES[nextIndex];
    chooseLocale(next.id);
    document.getElementById(`settings-language-${next.id}`)?.focus();
  }

  function clearFieldErrors(...keys: Array<keyof PasswordFieldErrors>) {
    setFieldErrors((previous) => {
      const next = { ...previous };
      for (const key of keys) next[key] = undefined;
      return next;
    });
    setFormError(null);
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError(null);
    const errors: PasswordFieldErrors = {};

    if (!currentPassword) {
      errors.current = t("settings.currentRequired");
    }
    if (!newPassword) {
      errors.next = t("settings.newRequired");
    } else if (newPassword.length < MIN_PASSWORD_LENGTH) {
      errors.next = t("settings.newMin", { min: MIN_PASSWORD_LENGTH });
    } else if (newPassword.length > MAX_PASSWORD_LENGTH) {
      errors.next = t("settings.newMax", { max: MAX_PASSWORD_LENGTH });
    } else if (newPassword === currentPassword) {
      errors.next = t("settings.newSame");
    }
    if (!confirmPassword) {
      errors.confirm = t("settings.confirmRequired");
    } else if (confirmPassword !== newPassword) {
      errors.confirm = t("settings.confirmMismatch");
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrent(false);
      setShowNew(false);
      setFieldErrors({});
      setFormError(null);
      toast(t("settings.passwordUpdated"), "success");
    } catch (e) {
      setFormError(
        e instanceof Error ? e.message : t("settings.passwordFailed"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h2 className="text-title-large text-on-surface">{t("settings.title")}</h2>
        <p className="mt-1 text-body-medium text-on-surface-variant">
          {t("settings.subtitle")}
        </p>
      </div>

      <section aria-labelledby="settings-appearance" className="space-y-3">
        <h3
          id="settings-appearance"
          className="text-title-medium text-on-surface"
        >
          {t("settings.appearance")}
        </h3>
        <Card variant="outlined" className="space-y-4 p-4 sm:p-5">
          <div>
            <p className="text-body-large text-on-surface">
              {t("settings.colorMode")}
            </p>
            <p className="mt-0.5 text-body-small text-on-surface-variant">
              {t("settings.colorModeHelp")}
            </p>
          </div>

          <SegmentedButton
            label={t("settings.colorMode")}
            value={mode}
            onChange={(value) => setMode(value as ThemeMode)}
            options={appearanceOptions}
          />

          <p
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 text-body-small text-on-surface-variant"
          >
            <Icon
              name={resolvedTheme === "dark" ? "dark_mode" : "light_mode"}
              className="text-[18px]"
            />
            {t("settings.showingTheme", {
              theme: t(
                resolvedTheme === "dark"
                  ? "settings.themeDark"
                  : "settings.themeLight",
              ),
            })}
          </p>
        </Card>
      </section>

      <section aria-labelledby="settings-language" className="space-y-3">
        <h3
          id="settings-language"
          className="text-title-medium text-on-surface"
        >
          {t("settings.language")}
        </h3>
        <Card variant="outlined" className="space-y-4 p-4 sm:p-5">
          <div>
            <p id="settings-language-label" className="text-body-large text-on-surface">
              {t("settings.languageLabel")}
            </p>
            <p className="mt-0.5 text-body-small text-on-surface-variant">
              {t("settings.languageHelp")}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-labelledby="settings-language-label"
            className="space-y-2"
          >
            {LOCALES.map((option, index) => {
              const selected = locale === option.id;
              return (
                <button
                  key={option.id}
                  id={`settings-language-${option.id}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => chooseLocale(option.id)}
                  onKeyDown={(event) => handleLanguageKeyDown(event, index)}
                  className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-sm border px-4 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                    selected
                      ? "border-primary bg-secondary-container text-on-secondary-container"
                      : "border-outline-variant text-on-surface hover:bg-on-surface/8 active:bg-on-surface/12"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        selected ? "border-primary" : "border-outline"
                      }`}
                      aria-hidden="true"
                    >
                      {selected ? (
                        <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                      ) : null}
                    </span>
                    <span className="truncate text-body-large">
                      {option.label}
                    </span>
                  </span>
                  {selected ? (
                    <Icon name="check" className="shrink-0 text-[20px]" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </Card>
      </section>

      <section aria-labelledby="settings-security" className="space-y-3">
        <h3
          id="settings-security"
          className="text-title-medium text-on-surface"
        >
          {t("settings.security")}
        </h3>
        <Card variant="outlined" className="space-y-4 p-4 sm:p-5">
          <p className="text-body-medium text-on-surface-variant">
            {t("settings.securityBody")}
          </p>

          <form
            className="space-y-4"
            onSubmit={(event) => void handlePasswordSubmit(event)}
            noValidate
            aria-busy={submitting}
          >
            <TextField
              id="settings-current-password"
              name="current-password"
              label={t("settings.currentPassword")}
              type={showCurrent ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={currentPassword}
              disabled={submitting}
              error={Boolean(fieldErrors.current)}
              helperText={fieldErrors.current}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                clearFieldErrors("current", "next");
              }}
              endAdornment={
                <IconButton
                  label={
                    showCurrent
                      ? t("settings.hideCurrent")
                      : t("settings.showCurrent")
                  }
                  onClick={() => setShowCurrent((visible) => !visible)}
                  disabled={submitting}
                >
                  <Icon
                    name={showCurrent ? "visibility_off" : "visibility"}
                    className="text-[20px]"
                  />
                </IconButton>
              }
            />

            <TextField
              id="settings-new-password"
              name="new-password"
              label={t("settings.newPassword")}
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              value={newPassword}
              disabled={submitting}
              error={Boolean(fieldErrors.next)}
              helperText={
                fieldErrors.next ??
                t("settings.passwordHint", {
                  min: MIN_PASSWORD_LENGTH,
                  max: MAX_PASSWORD_LENGTH,
                })
              }
              onChange={(event) => {
                setNewPassword(event.target.value);
                clearFieldErrors("next", "confirm");
              }}
              endAdornment={
                <IconButton
                  label={
                    showNew
                      ? t("settings.hideNew")
                      : t("settings.showNew")
                  }
                  onClick={() => setShowNew((visible) => !visible)}
                  disabled={submitting}
                >
                  <Icon
                    name={showNew ? "visibility_off" : "visibility"}
                    className="text-[20px]"
                  />
                </IconButton>
              }
            />

            <TextField
              id="settings-confirm-password"
              name="confirm-password"
              label={t("settings.confirmPassword")}
              type="password"
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              value={confirmPassword}
              disabled={submitting}
              error={Boolean(fieldErrors.confirm)}
              helperText={fieldErrors.confirm}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearFieldErrors("confirm");
              }}
            />

            {formError ? (
              <p
                role="alert"
                className="rounded-sm bg-error-container px-3 py-2 text-body-small text-on-error-container"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <Spinner className="text-[18px]" />
                ) : (
                  <Icon name="lock_reset" className="text-[18px]" />
                )}
                {submitting ? t("settings.changing") : t("settings.changePassword")}
              </Button>
            </div>
          </form>
        </Card>
      </section>
    </div>
  );
}
