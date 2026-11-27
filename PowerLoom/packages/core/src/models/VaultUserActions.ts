import type { UserAction } from "./UserAction";
import type { UserActionBuildError } from "./UserActionBuildError";

export interface VaultUserActions {
  actions: UserAction[];
  errors: UserActionBuildError[];
  /** The load goes on: some actions are missing here, or are as they loaded before. */
  stillBuilding?: boolean;
}
