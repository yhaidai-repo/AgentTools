import { z } from "zod";
import type { Action } from "../models/Action";
import type { UserActionList } from "../models/UserActionList";
import { userActionList } from "../userActions/userActionList";
import { vaultInput } from "./inputs";

// A first build takes seconds for each action, and the caller shouldn't hang on a whole vault of them.
const LISTING_WAIT_MILLISECONDS = 5_000;

// The vault's user actions as they load now. A chat or a run gets one as a tool only where its agent is granted it.
export const listUserActionsAction: Action<{ vault: string }, UserActionList> = {
  name: "actions.list",
  effect: "read",
  description: "List a docs vault's user actions (the folders under its actions/): each one's name, version, description, effect (read, write or destructive), what it declares it reaches (the built-in actions it reads and writes, outside hosts, secrets' names) and whether it needs a person's yes, and the folders that couldn't be loaded, with the build error. While actions are still being built it says so (stillBuilding): list them again. A user action is a tool (custom_<name>) only for an agent a person granted it to on the agent's Config page.",
  input: z.object({ vault: vaultInput }),
  async run(context, input) {
    if (!context.userActions) {
      return { ok: false, error: "User actions can't be listed from here (the caller loads none)." };
    }

    const loaded = await context.userActions.within(input.vault, LISTING_WAIT_MILLISECONDS);

    if (!loaded.ok) {
      return loaded;
    }

    return { ok: true, value: userActionList(loaded.value) };
  },
};
