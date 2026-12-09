import { translate, type MessageKey } from "./i18n";

export interface Destination {
  to: string;
  /** Translation key resolved against the active locale at render time. */
  labelKey: MessageKey;
  icon: string;
  end?: boolean;
}

/** Top-level destinations. Order is stable across every navigation form. */
export const destinations: Destination[] = [
  { to: "/", labelKey: "nav.home", icon: "download", end: true },
  { to: "/library", labelKey: "nav.library", icon: "video_library" },
  { to: "/playlists", labelKey: "nav.playlists", icon: "queue_music" },
  { to: "/settings", labelKey: "nav.settings", icon: "settings" },
  { to: "/help", labelKey: "nav.help", icon: "help" },
];

/** Admin-only destination, appended for accounts with `app_role = 'admin'`. */
export const adminDestination: Destination = {
  to: "/admin",
  labelKey: "nav.admin",
  icon: "admin_panel_settings",
  end: true,
};

/** Destinations visible to the current account. */
export function destinationsFor(isAdmin: boolean): Destination[] {
  return isAdmin ? [...destinations, adminDestination] : destinations;
}

/** Resolve a destination label in the active locale. */
export function destinationLabel(destination: Destination): string {
  return translate(destination.labelKey);
}

/*
 * The top app bar needs the human title of the playlist currently open
 * (curated or imported). The detail pages publish it here after loading, so
 * `titleForPath` stays a pure path function for every other destination.
 */
let activePlaylistTitle: string | null = null;
const titleListeners = new Set<() => void>();

export function setActivePlaylistTitle(title: string | null): void {
  const next = title?.trim() || null;
  if (next === activePlaylistTitle) return;
  activePlaylistTitle = next;
  titleListeners.forEach((listener) => listener());
}

export function subscribeActivePlaylistTitle(listener: () => void): () => void {
  titleListeners.add(listener);
  return () => {
    titleListeners.delete(listener);
  };
}

export function getActivePlaylistTitle(): string | null {
  return activePlaylistTitle;
}

export function titleForPath(
  pathname: string,
  playlistTitle: string | null = activePlaylistTitle,
): string {
  if (pathname === "/") return translate("nav.home");
  // One library with four sections behind a single destination.
  if (pathname === "/library" || pathname.startsWith("/library/")) {
    return translate("nav.library");
  }
  // Compatibility for bookmarks and redirects that still use the old paths;
  // the router replaces them with the matching `/library/<section>` route.
  if (
    pathname === "/songs" ||
    pathname === "/videos" ||
    pathname === "/artists" ||
    pathname === "/tracks"
  ) {
    return translate("nav.library");
  }
  if (pathname === "/playlists") return translate("nav.playlists");
  if (pathname.startsWith("/playlists/") && /\/add\/?$/.test(pathname)) {
    return translate("nav.addTracks");
  }
  if (pathname.startsWith("/playlists/")) {
    return playlistTitle?.trim() || translate("nav.playlist");
  }
  if (pathname.startsWith("/imported/")) {
    return playlistTitle?.trim() || translate("nav.importedPlaylist");
  }
  // `/install` is kept as a redirect for old bookmarks and links.
  if (pathname === "/help" || pathname === "/install") {
    return translate("nav.help");
  }
  if (pathname === "/settings") return translate("nav.settings");
  if (pathname.startsWith("/admin")) return translate("nav.administration");
  return translate("common.appName");
}
