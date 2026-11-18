import { z } from "zod";
import type { Command } from "../models/Command";
import type { CommandContext } from "../models/CommandContext";
import type { CheckedCodeRules } from "../models/CheckedCodeRules";
import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { CodeRulesCheck } from "../models/CodeRulesCheck";
import type { Outcome } from "../models/Outcome";
import type { RuleStatement } from "../models/RuleStatement";
import { codeRulesPath } from "../codeRules/codeRuleRegister";
import { codeRuleConflicts, ruleStatement } from "../codeRules/codeRuleConflicts";
import { repeatedGlobalRules, sameRuleGroups } from "../codeRules/sameCodeRule";
import { skillRuleCoverage, skillStatements } from "../codeRules/skillRuleCoverage";
import { codeRuleFilesOf } from "./codeRuleFiles";
import { vaultInput } from "./inputs";

type CheckCodeRulesInput = { vault: string; repo: string; skill?: string };

// A repo's code rules checked by code, never changed: the same rule kept twice, a repo rule that repeats a global one, candidate contradictions between the
// rules (the vault's global ones included) and with the repo's coding skill, and the rules (the global ones too) that skill doesn't cite yet.
export const checkCodeRulesCommand: Command<CheckCodeRulesInput, CodeRulesCheck> = {
  name: "codeRules.check",
  effect: "read",
  description: "Check a repo's code rules (code-rules/<repo>.md, the RV-nnn rules Better Review learns from PR comments, and the vault's global GR-nnn rules in code-rules/global.md): duplicates (active rules of one note with the same rule and applies_to; keep the first id), repeatsOfGlobal (an active repo rule that repeats or overlaps an active global rule, same topic and applies_to: a global rule is never repeated in a repo note, so retire the repo rule as replaced by the GR id with codeRules_retire, or trim it to its repo-specific part), conflict candidates (two statements on one topic where one forbids or relaxes what the other asks for, among the active rules and, with skill, against the skill's lines; confirm each by reading both), and with skill the coverage: the repo's active rules the skill cites by id (e.g. \"(RV-005)\") and the ones it lacks, for a person to add to the skill.. When you report what this check or a check of code against the rules found, write the report in the format of the vault's code-rules/_report-template.md: the header of what was checked, a summary table, the findings grouped by rule with each rule's id and title (never a bare id), and the allowed exceptions, likely false alarms and decisions needed apart. Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repo: z.string().trim().min(1).describe("The repo the rules are for, as its code-rules note is named"),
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

function checkOf(rules: CheckedCodeRules, input: CheckCodeRulesInput, skillText: string | null): CodeRulesCheck {
  const activeRepo = rules.repo.filter((rule) => rule.active);
  const activeGlobal = rules.global.filter((rule) => rule.active);
  const active = [...activeRepo, ...activeGlobal];
  const statements: RuleStatement[] = [...active.map(ruleStatement), ...(skillText ? skillStatements(input.skill!, skillText) : [])];

  return {
    path: codeRulesPath(input.repo),
    activeRules: rules.repo.filter((rule) => rule.active).length,
    globalRules: rules.global.filter((rule) => rule.active).length,
    duplicates: [...sameRuleGroups(activeRepo), ...sameRuleGroups(activeGlobal)].map((group) => ({ ids: group.map((rule) => rule.id), title: group[0].title })),
    repeatsOfGlobal: repeatedGlobalRules(activeRepo, activeGlobal),
    conflicts: codeRuleConflicts(statements),
    skill: skillText ? skillRuleCoverage([...rules.repo, ...rules.global], input.skill!, skillText) : null,
  };
}

async function readRules(context: CommandContext, input: CheckCodeRulesInput): Promise<Outcome<CheckedCodeRules>> {
  const files = await codeRuleFilesOf(context, input.vault, [input.repo]);

  if (!files.ok) {
    return files;
  }

  const repo = files.value.find((file: CodeRuleFile) => file.repo !== null);

  if (!repo) {
    return { ok: false, error: `${input.vault} has no code rules for ${input.repo} (${codeRulesPath(input.repo)}).` };
  }

  return { ok: true, value: { repo: repo.rules, global: files.value.find((file) => file.repo === null)?.rules ?? [] } };
}

async function readSkillText(context: CommandContext, name: string): Promise<Outcome<string>> {
  const skill = context.skills.read ? await context.skills.read(name) : null;

  return skill ? { ok: true, value: skill.content } : { ok: false, error: `No skill named ${name} in the skill folders.` };
}
