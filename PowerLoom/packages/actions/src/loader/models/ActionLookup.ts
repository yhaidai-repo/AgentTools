import type { ActionHost } from "../../models/ActionHost";

/** The built-in actions, as far as a manifest is checked against them. */
export type ActionLookup = Pick<ActionHost, "effectOf"> & {
  /** Why a user action may not call this built-in at all, or null. */
  refusalOf(actionName: string): string | null;
};
