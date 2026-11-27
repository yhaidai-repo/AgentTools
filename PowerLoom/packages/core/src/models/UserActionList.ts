import type { ListedUserAction } from "./ListedUserAction";
import type { UserActionBuildError } from "./UserActionBuildError";

export interface UserActionList {
  actions: ListedUserAction[];
  errors: UserActionBuildError[];
  /** Present while actions are still being built, saying what to do. */
  stillBuilding?: string;
}
