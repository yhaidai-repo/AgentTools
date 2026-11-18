import { z } from "zod";
import type { Command } from "../models/Command";
import type { PbiPatch } from "../models/PbiPatch";
import type { UpdatedPbi } from "../models/UpdatedPbi";
import { pbiIdInput } from "./inputs";

const BRANCH_TYPES = ["feature", "improvement", "bugfix"] as const;

export const updatePbiCommand: Command<{ adoId: number } & PbiPatch, UpdatedPbi> = {
  name: "pbi.update",
  description:
    "Change fields of an existing PBI; only the fields you send change (pbi_get shows their values now). Ask the user for the new values, show them before calling, and send only what the user asked to change. " +
    "branchType: the type folder its work branch is named with at its first run (null: bugfix for a Bug, feature otherwise); a branch already stored keeps its name, change it with pbi_saveBranch. Not for a child item: it works on the branch of the top of its parents.",
  input: z.object({
    adoId: pbiIdInput,
    branchType: z.enum(BRANCH_TYPES).optional().describe("The type folder the work branch is named with"),
  }),
  async run(context, input) {
    const { adoId, ...patch } = input;

    if (Object.keys(patch).length === 0) {
      return { ok: false, error: "Nothing to change: send at least one of branchType." };
    }

    return context.powerloom.updatePbi(adoId, patch);
  },
};
