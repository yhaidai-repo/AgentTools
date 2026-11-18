import { FLOW_VIEW_COOKIE, type FlowView } from "./flowView";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Remembers the view in this browser; the server reads it on the next load. Without cookies the page still works. */
export function rememberFlowView(view: FlowView): void {
  try {
    document.cookie = `${FLOW_VIEW_COOKIE}=${view}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
  } catch {
    // Nothing to do: the view is only a convenience.
  }
}
