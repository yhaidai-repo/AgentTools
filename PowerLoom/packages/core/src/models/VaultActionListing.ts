import type { ListedUserAction } from "./ListedUserAction";
import type { UserActionBuildError } from "./UserActionBuildError";

/** A vault's user actions as a host last loaded them, for the pages of the apps, which load none. */
export interface VaultActionListing {
  vault: string;
  /** When the host loaded them (ISO time). */
  loadedAt: string;
  actions: ListedUserAction[];
  errors: UserActionBuildError[];
}
