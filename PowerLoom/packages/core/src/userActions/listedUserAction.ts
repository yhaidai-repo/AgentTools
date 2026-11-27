import { effectNameOf } from "../actions/effectNameOf";
import type { ListedUserAction } from "../models/ListedUserAction";
import type { UserAction } from "../models/UserAction";

const NOTHING_DECLARED = { reads: [], writes: [], hosts: [], secrets: [] };

/** A loaded user action as it is listed: what it is and what it declares, without the code that runs it. */
export function listedUserAction(action: UserAction): ListedUserAction {
  const { name, version, description, declares = NOTHING_DECLARED, needsPersonYes = false } = action;

  return { name, version, description, effect: effectNameOf(action), declares, needsPersonYes };
}
