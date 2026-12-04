import { z } from "zod";
import type { Action } from "../models/Action";
import type { PbiPatch } from "../models/PbiPatch";
import type { UpdatedPbi } from "../models/UpdatedPbi";
import { pbiIdInput } from "./inputs";

const BRANCH_TYPES = ["feature", "improvement", "bugfix"] as const;

export const updatePbiAction: Action<{ adoId: number } & PbiPatch, UpdatedPbi> = {
  name: "pbi.update",
  description:
    "Change fields of an existing PBI; only the fields you send change (pbi_get shows their values now). Ask the user for the new values, show them before calling, and send only what the user asked to change. " +
    "branchType: the type folder its work branch is named with at its first run (null: bugfix for a Bug, feature otherwise); a branch already stored keeps its name, change it with pbi_saveBranch. " +
    "base: the branch its work branch starts from (a hot-fix's release branch, e.g. Production/7.267; refused when its Azure DevOps repo lacks it); an empty string clears it (the repo's base, or a question again for a hot-fix). Not for a child item: its base and branch type are the top of its parents' (a child item's own branch is set with pbi_saveBranch).",
  input: z.object({
    adoId: pbiIdInput,
    branchType: z.enum(BRANCH_TYPES).optional().describe("The type folder the work branch is named with"),
    base: z.string().trim().optional().describe("The base branch, e.g. Production/7.267; empty clears it"),
  }),
  async run(context, input) {
    const { adoId, ...patch } = input;

    if (Object.keys(patch).length === 0) {
      return { ok: false, error: "Nothing to change: send at least one of branchType, base." };
    }

    return context.powerloom.updatePbi(adoId, patch);
  },
};
