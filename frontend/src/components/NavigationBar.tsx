import { NavLink } from "react-router-dom";
import Icon from "./Icon";
import { destinationsFor } from "../navigation";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n";

/** Material 3 navigation bar for compact windows. */
export default function NavigationBar() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const destinations = destinationsFor(profile?.app_role === "admin");

  return (
    <nav
      aria-label={t("nav.main")}
      className="flex h-[calc(6rem+env(safe-area-inset-bottom))] shrink-0 items-stretch border-t border-outline-variant bg-surface-container pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {destinations.map((destination) => (
        <NavLink
          key={destination.to}
          to={destination.to}
          end={destination.end}
          title={t(destination.labelKey)}
          className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-3 text-label-medium"
        >
          {({ isActive }) => (
            <>
              <span
                className={`flex h-9 w-full max-w-[4rem] items-center justify-center rounded-full transition-colors ${
                  isActive
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant group-hover:bg-on-surface/8 group-active:bg-on-surface/12"
                }`}
              >
                <Icon
                  name={destination.icon}
                  filled={isActive}
                  className="text-[26px]"
                />
              </span>
              <span
                className={`max-w-full truncate px-1 text-center leading-tight ${
                  isActive
                    ? "text-on-surface"
                    : "text-on-surface-variant"
                }`}
              >
                {t(destination.labelKey)}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
