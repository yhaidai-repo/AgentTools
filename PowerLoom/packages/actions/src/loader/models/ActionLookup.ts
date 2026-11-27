import type { ActionHost } from "../../models/ActionHost";

/** The built-in actions, as far as a manifest is checked against them. */
export type ActionLookup = Pick<ActionHost, "effectOf">;
