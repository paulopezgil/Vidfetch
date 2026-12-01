import { useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./AuthProvider";
import Button from "../components/Button";
import Card from "../components/Card";
import ErrorBanner from "../components/ErrorBanner";
import Icon from "../components/Icon";
import Spinner from "../components/Spinner";
import { useI18n } from "../i18n";

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface px-4 py-10 text-on-surface">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

function LoadingScreen({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div
      className="flex min-h-full flex-col items-center justify-center gap-3 bg-surface px-4 py-10 text-on-surface-variant"
      role="status"
      aria-live="polite"
    >
      <Spinner className="text-[32px]" />
      <p className="text-body-medium">{label ?? t("auth.loadingAccount")}</p>
    </div>
  );
}

function AuthErrorScreen() {
  const { error, refreshProfile, logout } = useAuth();
  const { t } = useI18n();
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await refreshProfile();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <Centered>
      <Card variant="filled" className="space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container">
            <Icon name="error" className="text-[24px]" />
          </span>
          <h1 className="text-title-large text-on-surface">
            {t("auth.profileErrorTitle")}
          </h1>
        </div>
        <ErrorBanner message={error ?? t("auth.serviceError")} />
        <p className="text-body-medium text-on-surface-variant">
          {t("auth.profileErrorBody")}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="text" onClick={() => void logout()}>
            {t("common.signOut")}
          </Button>
          <Button onClick={() => void retry()} disabled={retrying}>
            {retrying ? <Spinner /> : <Icon name="refresh" className="text-[20px]" />}
            {t("common.retry")}
          </Button>
        </div>
      </Card>
    </Centered>
  );
}

/** UX guard: anonymous visitors are sent to the login page. */
export function RequireAuth() {
  const { token, profile, loading, error } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!profile && error) return <AuthErrorScreen />;
  if (!profile) return <LoadingScreen label={t("auth.loadingProfile")} />;
  return <Outlet />;
}

/** UX guard: authenticated but unapproved accounts go to `/pending`. */
export function RequireApproved() {
  const { token, profile, loading, error } = useAuth();
  const { t } = useI18n();

  if (loading) return <LoadingScreen />;
  if (!token) return <Navigate to="/login" replace />;
  if (!profile && error) return <AuthErrorScreen />;
  if (!profile) return <LoadingScreen label={t("auth.loadingProfile")} />;
  if (!profile.is_approved) return <Navigate to="/pending" replace />;
  return <Outlet />;
}

function NotAuthorized() {
  const navigate = useNavigate();
  const { t } = useI18n();

  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <Card variant="filled" className="w-full max-w-md p-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-error-container text-on-error-container">
          <Icon name="lock" className="text-[32px]" />
        </div>
        <h1 className="mt-4 text-headline-small text-on-surface">
          {t("auth.notAuthorizedTitle")}
        </h1>
        <p className="mt-2 text-body-medium text-on-surface-variant">
          {t("auth.notAuthorizedBody")}
        </p>
        <div className="mt-6 flex justify-center">
          <Button onClick={() => navigate("/")}>
            <Icon name="home" className="text-[20px]" />
            {t("auth.backHome")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** UX guard: renders a not-authorized state for non-admin users. */
export function RequireAdmin() {
  const { token, profile, loading, error } = useAuth();
  const { t } = useI18n();

  if (loading) return <LoadingScreen />;
  if (!token) return <Navigate to="/login" replace />;
  if (!profile && error) return <AuthErrorScreen />;
  if (!profile) return <LoadingScreen label={t("auth.loadingProfile")} />;
  if (profile.app_role !== "admin") return <NotAuthorized />;
  return <Outlet />;
}
