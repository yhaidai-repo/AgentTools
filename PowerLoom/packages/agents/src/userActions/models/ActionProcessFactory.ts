import type { ActionHost, ActionProcess } from "@powerloom/actions";

/** The process that runs one call of a user action, reaching PowerLoom through the host. */
export type ActionProcessFactory = (host: ActionHost) => Pick<ActionProcess, "run">;
