import { z } from "zod";
import type { Command } from "../models/Command";
import type { SavedWorkBranch } from "../models/SavedWorkBranch";
import { pbiIdInput } from "./inputs";

export const savePbiBranchCommand: Command<{ adoId: number; branch: string; base?: string | null }, SavedWorkBranch> = {
  name: "pbi.saveBranch",
  description:
    "Set the work branch of an existing PBI: the branch its planning, implementation and builds use from the next run on; child items that shared its branch move with it. Ask the user for the name and show it to them before calling. " +
    "The name follows `<type>/<id>-<short-description>` (type feature, improvement or bugfix; the PBI's id; words of letters and digits in any case joined with '-', as the powerloom-create-branch skill names them, so a pull request's branch can be set as it is). A child item works on the branch of the top of its parents: set it there. Refused while a run works on the PBI or a child item that would move, or while an implement or fix task of theirs is open or in progress. " +
    "Existing worktrees are not renamed: the next run opens the new branch from its base, so commits on the old branch stay there. " +
    "`base` sets the branch the work branch starts from (a hot-fix's release branch, e.g. Production/7.267); an empty string clears it (the repo's base, or a question again for a hot-fix); leave it out to keep it. Show it to the user before calling too.",
  input: z.object({
    adoId: pbiIdInput,
    branch: z.string().trim().min(1).describe("The full branch name, e.g. feature/12345-short-title"),
    base: z.string().trim().nullable().optional().describe("The base branch, e.g. Production/7.267; empty clears it; leave out to keep it"),
  }),
  async run(context, input) {
    return context.powerloom.savePbiWorkBranch(input.adoId, input.branch, input.base ?? null);
  },
};
