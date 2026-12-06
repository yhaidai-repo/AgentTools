import type { RefFamily } from "./RefFamily";

// What a vault can own: every reference family, plus what the actions address by id without a reference (a flow, a
// task schedule, a pull request's review and its comments) and a vault named as an action's target.
export type OwnerFamily = RefFamily | "FLOW" | "SCHEDULE" | "PR" | "COMMENT" | "VAULT";
