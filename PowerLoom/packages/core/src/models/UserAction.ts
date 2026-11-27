import type { Action } from "./Action";

// An action a user wrote in a vault's actions/ folder, as the registry offers it beside the built-ins.
export interface UserAction extends Action<unknown, unknown> {
  version: string;
  buildKey: string;
}
