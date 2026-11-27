import type { ActionGrantState, ListedUserAction } from "@powerloom/core";

/** One user action on an agent's Config form. */
export interface CustomActionRow {
  /** The action's integration key. */
  key: string;
  name: string;
  state: ActionGrantState;
  /** What a save grants when the switch is on: the action's declaration as shown; the granted one for an action that isn't loaded. */
  declaration: string;
  /** The action as last loaded; null for a grant whose action isn't loaded now. */
  listed: ListedUserAction | null;
}
