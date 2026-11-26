import { z } from "zod";
import type { AddCodeRuleInput } from "../models/AddCodeRuleInput";
import type { ChangedCodeRule } from "../models/ChangedCodeRule";
import type { Command } from "../models/Command";
import { codeRuleCategoryInput, codeRuleExampleInput, codeRuleRepoInput, type CodeRuleExampleInput } from "./codeRuleInputs";
import { codeRuleExampleOf } from "./codeRuleExampleOf";
import { CODE_RULE_MEANING_CHECK } from "./codeRuleMeaningCheck";
import { oneLineInput, vaultInput } from "./inputs";

type AddCodeRuleCommandInput = Omit<AddCodeRuleInput, "example"> & { vault: string; example?: CodeRuleExampleInput };

// codeRules_add for a chat: the user is here to say yes, so the rule goes into the note at once.
export const addCodeRuleCommand: Command<AddCodeRuleCommandInput, ChangedCodeRule> = {
  name: "codeRules.add",
  description: `Add a code rule to a vault's note: a repo's (code-rules/<repo>.md, RV-nnn) or, for a rule that holds for every repo of the vault, the global one (code-rules/global.md, GR-nnn). A global rule is never repeated in a repo note, and a repo rule that repeats an active global rule is refused with that GR id. Ask the user the scope (a rule that holds for every repo goes to global), the category, the rule as one instruction, where it applies, why and its source (the PR, thread or conversation it comes from), and an optional Do / Don't example. Show the user the final text of the rule and add it after their yes. It gets the next free id (ids are never reused); the same rule already active in that note only gets the source added. ${CODE_RULE_MEANING_CHECK}`,
  input: z.object({
    vault: vaultInput,
    scope: z.enum(["repo", "global"]).describe("repo: for one repo's note; global: a rule that holds for every repo of the vault"),
    repo: codeRuleRepoInput.optional().describe("The repo's name for a repo rule, as its code-rules note is named; leave out for a global rule"),
    category: codeRuleCategoryInput,
    rule: oneLineInput.describe("The rule as one instruction, e.g. Filter in the query, not in memory"),
    appliesTo: oneLineInput.describe("Where it applies: folders, file names, languages or all"),
    why: oneLineInput.describe("Why the rule exists, in one line"),
    source: oneLineInput.describe("Where it comes from: the PR, thread or conversation"),
    example: codeRuleExampleInput.optional(),
  }),
  async run(context, { vault, example, ...rule }) {
    return context.powerloom.addCodeRule(vault, { ...rule, ...codeRuleExampleOf(example) });
  },
};
