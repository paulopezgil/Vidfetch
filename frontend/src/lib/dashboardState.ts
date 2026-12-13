import type { InfoResult } from "../types";

/**
 * State of the Downloads page.
 *
 * `url` is what the URL field shows, `submittedUrl` is the URL the shown
 * preview was resolved from. They are separate on purpose: editing the field
 * after a preview resolved must not silently download the edited URL, and a
 * started download clears both.
 */
export interface DashboardState {
  url: string;
  submittedUrl: string;
  info: InfoResult | null;
  infoError: string | null;
}

export type DashboardAction =
  /** The user is editing the field. */
  | { type: "typing"; url: string }
  /** `POST /api/info` resolved: show the preview for this URL. */
  | { type: "preview"; url: string; info: InfoResult }
  /** `POST /api/info` failed: keep the URL so the paste can be retried. */
  | { type: "previewFailed"; url: string; message: string }
  /** The download was accepted: return to pasting the next URL. */
  | { type: "downloadStarted" };

export const initialDashboardState: DashboardState = {
  url: "",
  submittedUrl: "",
  info: null,
  infoError: null,
};

/**
 * Transitions of the Downloads page.
 *
 * Kept as a pure reducer so the "back to pasting after a download" rule is
 * testable without a DOM: the field is driven by `url`, so clearing it here is
 * exactly what empties the field.
 */
export function dashboardReducer(
  state: DashboardState,
  action: DashboardAction,
): DashboardState {
  switch (action.type) {
    case "typing":
      return { ...state, url: action.url };
    case "preview":
      return {
        ...state,
        url: action.url,
        submittedUrl: action.url,
        info: action.info,
        infoError: null,
      };
    case "previewFailed":
      return {
        ...state,
        url: action.url,
        submittedUrl: action.url,
        info: null,
        infoError: action.message,
      };
    case "downloadStarted":
      return { ...state, url: "", submittedUrl: "", info: null, infoError: null };
    default:
      return state;
  }
}
