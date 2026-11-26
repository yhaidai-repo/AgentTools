import { z } from "zod";
import type { Command } from "../models/Command";
import type { PromoteCodeRulesInput } from "../models/PromoteCodeRulesInput";
import type { PromotedCodeRules } from "../models/PromotedCodeRules";
import { codeRuleCategoryInput, codeRuleExampleInput, codeRuleIdInput, codeRuleRepoInput, type CodeRuleExampleInput } from "./codeRuleInputs";
import { codeRuleExampleOf } from "./codeRuleExampleOf";
import { CODE_RULE_MEANING_CHECK } from "./codeRuleMeaningCheck";
import { oneLineInput, vaultInput } from "./inputs";

type PromoteCodeRulesCommandInput = Omit<PromoteCodeRulesInput, "example"> & { vault: string; example?: CodeRuleExampleInput };

export const promoteCodeRulesCommand: Command<PromoteCodeRulesCommandInput, PromotedCodeRules> = {
  name: "codeRules.promote",
  description: `Move repo rules that hold for every repo of the vault to the global note as ONE new GR-nnn rule with its own wording; the repo rules' sources are merged into it. Each repo copy is retired as replaced by the new GR id, or, when you give its repoPart, trimmed to only the part that is specific to that repo. Ask the user which repo rules to promote, the global wording (instruction, applies to, why, category) and, for each repo copy, whether it is retired or keeps a repo-specific part; show them the final global rule and the effect on each copy, and promote after their yes. Nothing is written when a named rule is missing or already retired. ${CODE_RULE_MEANING_CHECK}`,
  input: z.object({
    vault: vaultInput,
    category: codeRuleCategoryInput,
    rule: oneLineInput.describe("The global rule as one instruction"),
    appliesTo: oneLineInput.describe("Where it applies: folders, file names, languages or all"),
    why: oneLineInput.describe("Why the rule exists, in one line"),
    source: oneLineInput.optional().describe("An extra source for the global rule (the conversation that decided the promotion); the repo rules' sources are merged in already"),
    example: codeRuleExampleInput.optional(),
    rules: z.array(z.object({
      repo: codeRuleRepoInput.describe("The repo whose note holds the rule"),
      id: codeRuleIdInput.describe("The repo rule's id, e.g. RV-004"),
      repoPart: oneLineInput.optional().describe("The instruction that stays in the repo's note, for what is specific to this repo; leave out to retire the repo copy as replaced by the global rule"),
    })).min(1).max(50).describe("The repo rules to promote"),
  }),
  async run(context, { vault, example, ...promotion }) {
    return context.powerloom.promoteCodeRules(vault, { ...promotion, ...codeRuleExampleOf(example) });
  },
};
