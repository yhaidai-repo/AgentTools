/** What the Coordinator does to an open item of its execution (PowerLoom's CoordinatorActions). */
export const RESOLVE_ACTIONS = ["answer", "dismiss", "rerun"] as const;

export type ResolveAction = (typeof RESOLVE_ACTIONS)[number];
