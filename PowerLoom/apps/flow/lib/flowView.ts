export const FLOW_VIEWS = ["list", "canvas"] as const;

export type FlowView = typeof FLOW_VIEWS[number];

/** The cookie that remembers the last view, so the server renders it first. */
export const FLOW_VIEW_COOKIE = "powerloom-flow-view";

const DEFAULT_VIEW: FlowView = "list";

function known(value: string | undefined): FlowView | null {
  return FLOW_VIEWS.find((view) => view === value) ?? null;
}

/**
 * The view the Flows page opens in: the one the address asks for, else the one the cookie remembers, else the list. A flow the
 * address names (`?flow=`) is shown on the canvas, which is where the view opens on it.
 */
export function flowViewOf(requested: string | undefined, remembered: string | undefined, hasFocusedFlow: boolean): FlowView {
  return known(requested) ?? (hasFocusedFlow ? "canvas" : (known(remembered) ?? DEFAULT_VIEW));
}
