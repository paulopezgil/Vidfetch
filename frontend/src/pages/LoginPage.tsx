import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import Button from "../components/Button";
import Card from "../components/Card";
import ErrorBanner from "../components/ErrorBanner";
import Icon from "../components/Icon";
import IconButton from "../components/IconButton";
import Logo from "../components/Logo";
import SegmentedButton from "../components/SegmentedButton";
import Spinner from "../components/Spinner";
import TextField from "../components/TextField";
import { useI18n } from "../i18n";

type Mode = "signin" | "signup";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export default function LoginPage() {
  const { token, profile, loading, error, login, register } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

  if (loading) {
    return (
      <div
        className="flex min-h-full flex-col items-center justify-center gap-3 bg-surface px-4 text-on-surface-variant"
        role="status"
        aria-live="polite"
      >
        <Spinner className="text-[32px]" />
        <p className="text-body-medium">{t("common.loadingShort")}</p>
      </div>
    );
  }

  if (token) {
    // A pending account still has a session; `RequireApproved` holds it on
    // `/pending` until an administrator approves it.
    return <Navigate to={profile && !profile.is_approved ? "/pending" : "/"} replace />;
  }

  function switchMode(next: Mode) {
    setMode(next);
    setFormError(null);
    setFieldErrors({});
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    const nextFieldErrors: { email?: string; password?: string } = {};
    if (!trimmedEmail) {
      nextFieldErrors.email = t("auth.emailRequired");
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextFieldErrors.email = t("auth.emailInvalid");
    }
    if (!password) {
      nextFieldErrors.password = t("auth.passwordRequired");
    } else if (mode === "signup" && password.length < MIN_PASSWORD_LENGTH) {
      nextFieldErrors.password = t("auth.passwordMin", { min: MIN_PASSWORD_LENGTH });
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      if (mode === "signin") {
        await login(trimmedEmail, password);
      } else {
        await register(trimmedEmail, password);
      }
    } catch (e) {
      setFormError(
        e instanceof Error ? e.message : t("auth.loginFailed"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-surface px-4 py-10 text-on-surface">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo className="h-16 w-16" />
          <h1 className="mt-4 text-headline-medium text-on-surface">
            {t("common.appName")}
          </h1>
          <p className="mt-1 text-body-large text-on-surface-variant">
            {t("auth.tagline")}
          </p>
        </div>

        <Card variant="elevated" className="space-y-5 p-6 sm:p-8">
          <div className="space-y-1 text-center">
            <h2 className="text-title-large text-on-surface">
              {mode === "signup" ? t("auth.signUp") : t("auth.signIn")}
            </h2>
            <p className="text-body-medium text-on-surface-variant">
              {t("auth.loginSubtitle")}
            </p>
          </div>

          {error ? <ErrorBanner message={error} /> : null}
          {formError ? <ErrorBanner message={formError} /> : null}

          <SegmentedButton
            label={t("auth.accessType")}
            value={mode}
            onChange={(value) =>
              switchMode(value === "signup" ? "signup" : "signin")
            }
            options={[
              {
                value: "signin",
                label: t("auth.signIn"),
                icon: "login",
                mirrorInRtl: true,
              },
              { value: "signup", label: t("auth.signUp"), icon: "person_add" },
            ]}
          />

          <form
            className="space-y-4"
            onSubmit={(event) => void handleSubmit(event)}
            noValidate
          >
            <TextField
              id="login-email"
              label={t("auth.email")}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              disabled={submitting}
              error={Boolean(fieldErrors.email)}
              helperText={fieldErrors.email}
              onChange={(event) => {
                setEmail(event.target.value);
                setFieldErrors((previous) => ({
                  ...previous,
                  email: undefined,
                }));
              }}
            />
            <TextField
              id="login-password"
              label={t("auth.password")}
              type={showPassword ? "text" : "password"}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              required
              value={password}
              disabled={submitting}
              error={Boolean(fieldErrors.password)}
              helperText={
                fieldErrors.password ??
                (mode === "signup"
                  ? t("auth.passwordMinHint", { min: MIN_PASSWORD_LENGTH })
                  : undefined)
              }
              onChange={(event) => {
                setPassword(event.target.value);
                setFieldErrors((previous) => ({
                  ...previous,
                  password: undefined,
                }));
              }}
              endAdornment={
                <IconButton
                  label={
                    showPassword
                      ? t("auth.hidePassword")
                      : t("auth.showPassword")
                  }
                  onClick={() => setShowPassword((visible) => !visible)}
                  disabled={submitting}
                >
                  <Icon
                    name={showPassword ? "visibility_off" : "visibility"}
                    className="text-[20px]"
                  />
                </IconButton>
              }
            />
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <Spinner />
              ) : (
                <Icon
                  name={mode === "signin" ? "login" : "person_add"}
                  className={`text-[20px] ${
                    mode === "signin" ? "rtl:-scale-x-100" : ""
                  }`}
                />
              )}
              {mode === "signin" ? t("auth.signIn") : t("auth.createAccount")}
            </Button>
          </form>

          <div className="flex items-start gap-3 rounded-md bg-surface-container-high p-3 text-on-surface-variant">
            <Icon name="info" className="shrink-0 text-[20px]" />
            <p className="text-body-small">{t("auth.pendingNotice")}</p>
          </div>

          <p className="text-center text-body-small text-on-surface-variant">
            {t("auth.termsNotice")}
          </p>
        </Card>

        <p className="mt-6 text-center text-body-small text-on-surface-variant">
          {t("common.poweredBy")}
        </p>
      </div>
    </div>
  );
}
