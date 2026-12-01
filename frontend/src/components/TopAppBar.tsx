import { useMemo, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import {
  getActivePlaylistTitle,
  subscribeActivePlaylistTitle,
  titleForPath,
} from "../navigation";
import { useI18n } from "../i18n";
import UserMenu from "./UserMenu";
import Logo from "./Logo";

/** Material 3 top app bar. */
export default function TopAppBar() {
  const { pathname } = useLocation();
  const playlistTitle = useSyncExternalStore(
    subscribeActivePlaylistTitle,
    getActivePlaylistTitle,
    getActivePlaylistTitle,
  );
  // Subscribe to the locale so the route title is re-resolved on change.
  const { locale } = useI18n();
  const title = useMemo(
    () => titleForPath(pathname, playlistTitle),
    [locale, pathname, playlistTitle],
  );

  return (
    <header className="flex min-h-16 shrink-0 items-center gap-3 bg-surface px-4 pt-[env(safe-area-inset-top)] sm:px-6">
      <Logo className="h-9 w-9 lg:hidden" />
      <h1 className="min-w-0 flex-1 truncate text-title-large text-on-surface">
        {title}
      </h1>
      <UserMenu />
    </header>
  );
}
