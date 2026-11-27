import { shortBuildError } from "../actions/shortBuildError";
import type { UserActionList } from "../models/UserActionList";
import type { VaultUserActions } from "../models/VaultUserActions";
import { listedUserAction } from "./listedUserAction";

const STILL_BUILDING = "Still building: some actions aren't listed yet, or show as they loaded before. List them again in a moment.";

/** A vault's loaded user actions as a list, the build errors without the host's folders. */
export function userActionList({ actions, errors, stillBuilding }: VaultUserActions): UserActionList {
  const shortened = errors.map(({ name, error }) => ({ name, error: shortBuildError(error) }));

  return { actions: actions.map(listedUserAction), errors: shortened, ...(stillBuilding ? { stillBuilding: STILL_BUILDING } : {}) };
}
