export const CLAIM_TOOL = "sql_local_claim";
export const RELEASE_TOOL = "sql_local_release";

// Other agents' writes within this many minutes stop a restore (replacing), reset or remove of the same server.
export const ACTIVITY_WINDOW_MINUTES = 15;
export const DEFAULT_CLAIM_MINUTES = 30;
export const MAX_CLAIM_MINUTES = 120;
