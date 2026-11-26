import { z } from "zod";
import type { ChangedCodeRule } from "../models/ChangedCodeRule";
import type { Command } from "../models/Command";
import type { UpdateCodeRuleInput } from "../models/UpdateCodeRuleInput";
import { codeRuleExampleInput, codeRuleIdInput, codeRuleRepoInput, type CodeRuleExampleInput } from "./codeRuleInputs";
import { codeRuleExampleOf } from "./codeRuleExampleOf";
import { CODE_RULE_MEANING_CHECK } from "./codeRuleMeaningCheck";
import { oneLineInput, vaultInput } from "./inputs";

type UpdateCodeRuleCommandInput = Omit<UpdateCodeRuleInput, "example"> & { vault: string; example?: CodeRuleExampleInput };

export const updateCodeRuleCommand: Command<UpdateCodeRuleCommandInput, ChangedCodeRule> = {
  name: "codeRules.update",
  description: `Edit one active code rule: its instruction, where it applies, why or its example (what you send replaces it, what you leave out stays). The change and its reason are added to the rule's status line as Updated: <date> (<reason>); the id stays. Ask the user what to change and why, show them the rule's final text, and update it after their yes. A retired rule is not edited: add a new one. ${CODE_RULE_MEANING_CHECK}`,
  input: z.object({
    vault: vaultInput,
    repo: codeRuleRepoInput.optional(),
    id: codeRuleIdInput,
    rule: oneLineInput.optional().describe("The new instruction"),
    appliesTo: oneLineInput.optional().describe("The new where-it-applies"),
    why: oneLineInput.optional().describe("The new reason"),
    example: codeRuleExampleInput.optional().describe("The new example; it replaces the old one"),
    changeReason: oneLineInput.describe("Why the rule changes, for its status line"),
  }),
  async run(context, { vault, example, ...change }) {
    return context.powerloom.updateCodeRule(vault, { ...change, ...codeRuleExampleOf(example) });
  },
};
