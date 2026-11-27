import { z } from "zod";
import type { Action } from "../models/Action";
import type { ListedUserAction } from "../models/ListedUserAction";
import type { UserAction } from "../models/UserAction";
import type { UserActionList } from "../models/UserActionList";
import type { VaultUserActions } from "../models/VaultUserActions";
import { effectNameOf } from "./effectNameOf";
import { vaultInput } from "./inputs";
import { shortBuildError } from "./shortBuildError";

const NOTHING_DECLARED = { reads: [], writes: [], hosts: [], secrets: [] };
// A first build takes seconds for each action, and the caller shouldn't hang on a whole vault of them.
const LISTING_WAIT_MILLISECONDS = 5_000;
const STILL_BUILDING = "Still building: some actions aren't listed yet, or show as they loaded before. List them again in a moment.";

// The vault's user actions as they load now. They are listed only: no chat or run is offered one as a tool yet.
export const listUserActionsAction: Action<{ vault: string }, UserActionList> = {
  name: "actions.list",
  effect: "read",
  description: "List a docs vault's user actions (the folders under its actions/): each one's name, version, effect (read, write or destructive), what it declares it reaches (the built-in actions it reads and writes, outside hosts, secrets' names) and whether it needs a person's yes, and the folders that couldn't be loaded, with the build error. While actions are still being built it says so (stillBuilding): list them again. Listed only: a user action can't be called as a tool yet.",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    if (!context.userActions) {
      return { ok: false, error: "User actions can't be listed from here (the caller loads none)." };
    }

    const loaded = await context.userActions.within(input.vault, LISTING_WAIT_MILLISECONDS);

    if (!loaded.ok) {
      return loaded;
    }

    return { ok: true, value: listOf(loaded.value) };
  },
};

function listOf({ actions, errors, stillBuilding }: VaultUserActions): UserActionList {
  const shortened = errors.map(({ name, error }) => ({ name, error: shortBuildError(error) }));

  return { actions: actions.map(listed), errors: shortened, ...(stillBuilding ? { stillBuilding: STILL_BUILDING } : {}) };
}

function listed(action: UserAction): ListedUserAction {
  const { name, version, declares = NOTHING_DECLARED, needsPersonYes = false } = action;

  return { name, version, effect: effectNameOf(action), declares, needsPersonYes };
}
