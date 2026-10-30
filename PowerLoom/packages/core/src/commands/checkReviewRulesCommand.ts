import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Command } from "../models/Command";
import type { CommandContext } from "../models/CommandContext";
import type { Outcome } from "../models/Outcome";
import type { ReviewRule } from "../models/ReviewRule";
import type { ReviewRulesCheck } from "../models/ReviewRulesCheck";
import type { RuleStatement } from "../models/RuleStatement";
import { parseReviewRules, reviewRulesPath } from "../reviewRules/reviewRuleRegister";
import { reviewRuleConflicts, ruleStatement } from "../reviewRules/reviewRuleConflicts";
import { sameRuleGroups } from "../reviewRules/sameReviewRule";
import { skillRuleCoverage, skillStatements } from "../reviewRules/skillRuleCoverage";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { vaultInput } from "./inputs";

type CheckReviewRulesInput = { vault: string; repo: string; skill?: string };

// A repo's review rules checked by code, never changed: the same rule kept twice, candidate contradictions between the
// rules and with the repo's coding skill, and the rules that skill doesn't cite yet.
export const checkReviewRulesCommand: Command<CheckReviewRulesInput, ReviewRulesCheck> = {
  name: "reviewRules.check",
  effect: "read",
  description: "Check a repo's review rules (review-rules/<repo>.md, the RV-nnn rules Better Review learns from PR comments): duplicates (active rules with the same rule and applies_to; keep the first id), conflict candidates (two statements on one topic where one forbids or relaxes what the other asks for, among the active rules and, with skill, against the skill's lines; confirm each by reading both), and with skill the coverage: active rules the skill cites by id (e.g. \"(RV-005)\") and the ones it lacks, for a person to add to the skill. Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repo: z.string().trim().min(1).describe("The repo the rules are for, as its review-rules note is named"),
    skill: z.string().trim().min(1).optional().describe("The repo's coding skill (from skill_list), to check conflicts and coverage against"),
  }),
  async run(context, input) {
    const rules = await readRules(context, input);

    if (!rules.ok) {
      return rules;
    }

    const skill = input.skill ? await readSkillText(context, input.skill) : null;

    if (skill && !skill.ok) {
      return skill;
    }

    return { ok: true, value: checkOf(rules.value, input, skill?.value ?? null) };
  },
};

function checkOf(rules: ReviewRule[], input: CheckReviewRulesInput, skillText: string | null): ReviewRulesCheck {
  const active = rules.filter((rule) => rule.active);
  const statements: RuleStatement[] = [...active.map(ruleStatement), ...(skillText ? skillStatements(input.skill!, skillText) : [])];

  return {
    path: reviewRulesPath(input.repo),
    activeRules: active.length,
    duplicates: sameRuleGroups(active).map((group) => ({ ids: group.map((rule) => rule.id), title: group[0].title })),
    conflicts: reviewRuleConflicts(statements),
    skill: skillText ? skillRuleCoverage(rules, input.skill!, skillText) : null,
  };
}

async function readRules(context: CommandContext, input: CheckReviewRulesInput): Promise<Outcome<ReviewRule[]>> {
  const root = await mountedVaultRoot(input.vault, context.db);

  if (!root.ok) {
    return root;
  }

  const path = reviewRulesPath(input.repo);
  const text = await readFile(join(root.value, path), "utf8").catch(() => null);

  return text === null ? { ok: false, error: `${input.vault} has no review rules for ${input.repo} (${path}).` } : { ok: true, value: parseReviewRules(text) };
}

async function readSkillText(context: CommandContext, name: string): Promise<Outcome<string>> {
  const skill = context.skills.read ? await context.skills.read(name) : null;

  return skill ? { ok: true, value: skill.content } : { ok: false, error: `No skill named ${name} in the skill folders.` };
}
