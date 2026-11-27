import type { ActionBuildError } from "./ActionBuildError";
import type { LoadedAction } from "./LoadedAction";

export interface VaultActions {
  actions: LoadedAction[];
  errors: ActionBuildError[];
}
