import { useEffect, type ReactNode } from "react";
import { useTransfers } from "./transfers";

/**
 * Mounts the transfer queue lifecycle in the app shell.
 *
 * The queue itself lives at module scope, so a route change never interrupts a
 * chunked transfer. This shell-level component adds the one piece that must
 * follow mounting: while something is in flight, leaving the page asks for
 * confirmation so a half-finished device save is not lost by accident.
 */
export function TransfersProvider({ children }: { children: ReactNode }) {
  const { summary } = useTransfers();
  const busy = summary.active > 0;

  useEffect(() => {
    if (!busy) return;

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [busy]);

  return <>{children}</>;
}
