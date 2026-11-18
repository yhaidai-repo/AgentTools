import { z } from "zod";
import type { ChangedCodeRule } from "../models/ChangedCodeRule";
import type { Command } from "../models/Command";
import type { RetireCodeRuleInput } from "../models/RetireCodeRuleInput";
import { codeRuleIdInput, codeRuleRepoInput } from "./codeRuleInputs";
import { oneLineInput, vaultInput } from "./inputs";

export const retireCodeRuleCommand: Command<RetireCodeRuleInput & { vault: string }, ChangedCodeRule> = {
  name: "codeRules.retire",
  description: "Take an active code rule out of use, with the reason: with replacedBy (the id of the rule that now says it) the status line becomes > **Retired** … · replaced by <id> (<date>); without it the rule is marked [RESOLVED] (what it guarded against no longer applies). The rule keeps its id, which is never reused, and agents stop reading it. Ask the user which rule, why, and what replaces it, if anything; show them the result and retire it after their yes.",
  input: z.object({
    vault: vaultInput,
    repo: codeRuleRepoInput.optional(),
    id: codeRuleIdInput,
    reason: oneLineInput.describe("Why the rule is retired"),
    replacedBy: codeRuleIdInput.optional().describe("The rule that replaces it; leave out to mark it [RESOLVED]"),
  }),
  async run(context, { vault, ...retirement }) {
    return context.powerloom.retireCodeRule(vault, retirement);
  },
};
