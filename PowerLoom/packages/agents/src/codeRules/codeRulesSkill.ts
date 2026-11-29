import type { GsdSeedFile } from "@agenttools/runtime";
import type { RunCodeRules } from "./models/RunCodeRules";

// GSD hands a skill to a sub-agent through agent_skills (see worktreeShellContract). This one is under .claude/, not
// .planning/: the run can't rewrite its rules there, and neither folder reaches the work branch's commits.
const SKILL_FOLDER = "powerloom-skills/powerloom-code-rules";
const ALL_RULES_FILE = "ALL-RULES.md";

export const CODE_RULES_SKILL_PATH = `.claude/${SKILL_FOLDER}`;

// A rule break may not be deferred (WWW-058): GSD's code review is advisory and lets a finding be left for later.
export const CODE_RULES_CONTRACT = [
  "## The team's code rules",
  "Every line you add or change follows the rules below: the repo's own and the vault's global ones. Where they contradict, the repo's rule wins. They apply to what the change adds or rewrites, unless a rule says otherwise.",
  "- Planning and plan checking: no task may require breaking a rule; a plan that does is reported as a blocker.",
  "- Writing or fixing code: read the rules before the first edit, and check your own diff against them before each commit.",
  "- Reviewing: check every added or changed line against them; report each break as a finding of severity Warning or higher, naming the rule's id, the file and the line.",
  "- Verifying: a rule break left in the changed files is a gap that names the rule's id.",
  "- Never defer, skip or accept a rule break: it is fixed before the work counts as done. One that truly can't be fixed is reported to whoever started you, naming the rule's id, the file, the line and why (an executor stops with `## CHECKPOINT REACHED`), so a person decides.",
].join("\n");

/** The seed's files under .claude/ that give these rules; none when there is no rule to give. */
export function codeRulesFiles(rules: RunCodeRules): GsdSeedFile[] {
  if (!hasRules(rules)) {
    return [];
  }

  const skill = { path: `${SKILL_FOLDER}/SKILL.md`, content: skillText(rules) };

  return rules.all ? [skill, { path: `${SKILL_FOLDER}/${ALL_RULES_FILE}`, content: `${rules.all}\n` }] : [skill];
}

/** agent_skills with the rules skill added to these sub-agents. */
export function withCodeRulesSkill(skills: Record<string, string[]>, agents: string[], rules: RunCodeRules): Record<string, string[]> {
  if (!hasRules(rules)) {
    return skills;
  }

  const added = agents.map((agent) => [agent, [...(skills[agent] ?? []), CODE_RULES_SKILL_PATH]]);

  return { ...skills, ...Object.fromEntries(added) };
}

function hasRules(rules: RunCodeRules): boolean {
  return rules.matched !== "" || rules.unmatched.length > 0;
}

function skillText(rules: RunCodeRules): string {
  const header = "---\nname: powerloom-code-rules\ndescription: The team's code rules, to follow in every line you plan, write, review or verify.\n---";

  return `${[header, CODE_RULES_CONTRACT, rules.matched, unmatchedSection(rules.unmatched)].filter(Boolean).join("\n\n")}\n`;
}

function unmatchedSection(lines: string[]): string {
  if (lines.length === 0) {
    return "";
  }

  return [
    "## Other rules",
    `These weren't matched to the files the plan names. When one fits what you plan, write or check, and for any file the plan doesn't name, read its full text in \`${CODE_RULES_SKILL_PATH}/${ALL_RULES_FILE}\` and follow it.`,
    "",
    ...lines,
  ].join("\n");
}
