import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import type { AdminUser, AdminUserList } from "../types/auth";
import { approveUser, listAdminUsers, revokeUser } from "../lib/api";
import { formatDate } from "../lib";
import { useI18n } from "../i18n";
import AdminPasswordResetDialog from "../components/AdminPasswordResetDialog";
import Button from "../components/Button";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import Icon from "../components/Icon";
import Spinner from "../components/Spinner";
import { useToast } from "../components/Toast";

function ApprovalChip({ approved }: { approved: boolean }) {
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-label-medium ${
        approved
          ? "bg-success-container text-on-success-container"
          : "bg-warning-container text-on-warning-container"
      }`}
    >
      <Icon
        name={approved ? "check_circle" : "schedule"}
        className="text-[16px]"
      />
      {approved ? t("admin.approved") : t("admin.pending")}
    </span>
  );
}

function RoleChip({ role }: { role: AdminUser["app_role"] }) {
  const { t } = useI18n();
  const isAdmin = role === "admin";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-label-medium ${
        isAdmin
          ? "bg-primary-container text-on-primary-container"
          : "bg-surface-container-highest text-on-surface-variant"
      }`}
    >
      <Icon
        name={isAdmin ? "shield_person" : "person"}
        className="text-[16px]"
      />
      {isAdmin ? t("admin.admin") : t("admin.user")}
    </span>
  );
}

export default function AdminPage() {
  const { profile: me } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const [data, setData] = useState<AdminUserList | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await listAdminUsers({ limit: 100 });
      setData(next);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t("admin.loadFailed"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  async function mutate(user: AdminUser, action: "approve" | "revoke") {
    setBusyId(user.id);
    try {
      if (action === "approve") {
        await approveUser(user.id);
      } else {
        await revokeUser(user.id);
      }
      toast(
        action === "approve"
          ? t("admin.accessApproved", { email: user.email })
          : t("admin.accessRevoked", { email: user.email }),
        "success",
      );
      await load();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("admin.updateFailed");
      setError(message);
      toast(message, "error");
    } finally {
      setBusyId(null);
    }
  }

  const users = data?.users ?? [];
  const pendingCount = users.filter((user) => !user.is_approved).length;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-title-large text-on-surface">{t("admin.title")}</h2>
          <p className="mt-1 text-body-medium text-on-surface-variant">
            {t("admin.subtitle")}
          </p>
        </div>
        <Button
          variant="tonal"
          onClick={() => void handleRefresh()}
          disabled={refreshing || busyId !== null}
        >
          {refreshing ? (
            <Spinner />
          ) : (
            <Icon name="refresh" className="text-[20px]" />
          )}
          {t("admin.refresh")}
        </Button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <div
          className="flex items-center justify-center gap-3 py-16 text-body-medium text-on-surface-variant"
          role="status"
          aria-live="polite"
        >
          <Spinner /> {t("admin.loading")}
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          icon="group"
          title={t("admin.emptyTitle")}
          description={t("admin.emptyBody")}
        />
      ) : (
        <>
          <p className="text-body-small text-on-surface-variant">
            {t("admin.summary", {
              total: data?.total ?? users.length,
              pending: pendingCount,
            })}
          </p>
          <Card variant="outlined" className="overflow-hidden">
            {users.map((user, index) => {
              const isSelf = user.id === me?.id;
              const busy = busyId === user.id;
              return (
                <div
                  key={user.id}
                  className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center ${
                    index > 0 ? "border-t border-outline-variant" : ""
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-title-medium text-on-primary-container">
                    {(user.email || "?").charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-title-small text-on-surface">
                        {user.email || t("admin.noEmail")}
                      </p>
                      {isSelf ? (
                        <span className="rounded-sm bg-secondary-container px-2 py-0.5 text-label-small text-on-secondary-container">
                          {t("admin.self")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ApprovalChip approved={user.is_approved} />
                      <RoleChip role={user.app_role} />
                      {user.approved_at ? (
                        <span className="text-body-small text-on-surface-variant">
                          {t("admin.approvedAt", {
                            date: formatDate(user.approved_at),
                          })}
                        </span>
                      ) : user.created_at ? (
                        <span className="text-body-small text-on-surface-variant">
                          {t("admin.createdAt", {
                            date: formatDate(user.created_at),
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => setResetUser(user)}
                      disabled={isSelf || busyId !== null}
                      title={
                        isSelf ? t("admin.resetSelfTitle") : undefined
                      }
                    >
                      <Icon name="key" className="text-[18px]" />
                      {t("admin.resetPassword")}
                    </Button>
                    {user.is_approved ? (
                      <Button
                        variant="outlined"
                        size="sm"
                        onClick={() => void mutate(user, "revoke")}
                        disabled={isSelf || busyId !== null}
                        title={
                          isSelf ? t("admin.revokeSelfTitle") : undefined
                        }
                      >
                        {busy ? (
                          <Spinner />
                        ) : (
                          <Icon name="block" className="text-[18px]" />
                        )}
                        {t("admin.revoke")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => void mutate(user, "approve")}
                        disabled={busyId !== null}
                      >
                        {busy ? (
                          <Spinner />
                        ) : (
                          <Icon name="check" className="text-[18px]" />
                        )}
                        {t("admin.approve")}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}

      <AdminPasswordResetDialog
        open={resetUser !== null}
        user={resetUser}
        onClose={() => setResetUser(null)}
        onReset={(user) =>
          toast(t("admin.passwordReset", { email: user.email }), "success")
        }
      />
    </div>
  );
}
