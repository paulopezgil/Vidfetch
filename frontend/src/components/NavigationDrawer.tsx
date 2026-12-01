import { NavLink } from "react-router-dom";
import Icon from "./Icon";
import { destinationsFor } from "../navigation";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n";
import Logo from "./Logo";

/** Material 3 navigation drawer for expanded windows. */
export default function NavigationDrawer() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const destinations = destinationsFor(profile?.app_role === "admin");

  return (
    <nav
      aria-label={t("nav.main")}
      className="hidden w-72 shrink-0 flex-col gap-1 border-e border-outline-variant bg-surface py-4 lg:flex"
    >
      <div className="mb-4 flex items-center gap-3 px-6">
        <Logo className="h-10 w-10" />
        <span className="text-title-large text-on-surface">
          {t("common.appName")}
        </span>
      </div>

      {destinations.map((destination) => (
        <NavLink
          key={destination.to}
          to={destination.to}
          end={destination.end}
          className={({ isActive }) =>
            `mx-3 flex h-14 items-center gap-3 rounded-full px-4 text-label-large transition-colors ${
              isActive
                ? "bg-secondary-container"
                : "hover:bg-on-surface/8 active:bg-on-surface/12"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                name={destination.icon}
                filled={isActive}
                className={`text-[24px] ${
                  isActive ? "text-on-secondary-container" : "text-on-surface-variant"
                }`}
              />
              <span
                className={
                  isActive ? "text-on-secondary-container" : "text-on-surface-variant"
                }
              >
                {t(destination.labelKey)}
              </span>
            </>
          )}
        </NavLink>
      ))}

      <div className="mt-auto px-6 py-4 text-body-small text-on-surface-variant">
        {t("nav.poweredBy")}
      </div>
    </nav>
  );
}
