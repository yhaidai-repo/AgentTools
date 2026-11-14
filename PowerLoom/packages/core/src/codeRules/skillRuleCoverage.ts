import type { CodeRule } from "../models/CodeRule";
import type { RuleStatement } from "../models/RuleStatement";
import type { SkillRuleCoverage } from "../models/SkillRuleCoverage";

// "(RV-005)", "RV-014, GR-026" and ranges such as "RV-021 to RV-025".
const CITATION = /\b(RV|GR)-(\d+)(?:\s*(?:to|–|—|\.\.)\s*(?:(?:RV|GR)-)?(\d+))?/g;
// A longer "range" is a typo, not a citation of every rule in between.
const MAX_RANGE = 50;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;
const FENCE = /^\s*(```|~~~)/;
const LIST_MARK = /^\s*(?:[-*+]|\d+\.)\s+/;

// The rules a coding skill already carries, by the ids it cites, and the active ones it lacks. The skill is never
// changed here: a person or a chat adds what is missing.
export function skillRuleCoverage(rules: CodeRule[], skill: string, skillText: string): SkillRuleCoverage {
  const cited = new Set(citedRuleIds(skillText));
  const known = new Set(rules.map((rule) => rule.id));
  const active = rules.filter((rule) => rule.active);

  return {
    skill,
    cited: active.filter((rule) => cited.has(rule.id)).map((rule) => rule.id),
    missing: active.filter((rule) => !cited.has(rule.id)).map((rule) => ({ id: rule.id, title: rule.title })),
    citesRetired: rules.filter((rule) => !rule.active && cited.has(rule.id)).map((rule) => rule.id),
    unknown: [...cited].filter((id) => !known.has(id)),
  };
}

export function citedRuleIds(text: string): string[] {
  const ids = [...text.matchAll(CITATION)].flatMap((match) => citedNumbers(Number(match[2]), match[3] ? Number(match[3]) : null).map((number) => ruleId(match[1], number)));

  return [...new Set(ids)];
}

// Each line of the skill's body (no frontmatter, headings or code blocks) as a statement the conflict check compares.
export function skillStatements(skill: string, skillText: string): RuleStatement[] {
  const offset = FRONTMATTER.exec(skillText)?.[0].split("\n").length ?? 1;
  const lines = skillText.replace(FRONTMATTER, "").split(/\r?\n/);
  const fenced = insideFences(lines);

  return lines
    .map((line, index) => ({ line: line.replace(LIST_MARK, "").trim(), number: index + offset, fenced: fenced[index] }))
    .filter((entry) => entry.line.length > 0 && !entry.fenced && !entry.line.startsWith("#"))
    .map((entry) => ({ ref: `${skill} line ${entry.number}`, text: entry.line, cites: citedRuleIds(entry.line), fromSkill: true }));
}

// A fence line counts as inside, so neither the fence nor the code is a statement.
function insideFences(lines: string[]): boolean[] {
  let open = false;

  return lines.map((line) => {
    const fence = FENCE.test(line);
    const inside = open || fence;

    open = fence ? !open : open;

    return inside;
  });
}

function citedNumbers(first: number, last: number | null): number[] {
  const isRange = last !== null && last > first && last - first <= MAX_RANGE;

  return isRange ? Array.from({ length: last - first + 1 }, (_, index) => first + index) : [first];
}

function ruleId(prefix: string, number: number): string {
  return `${prefix}-${String(number).padStart(3, "0")}`;
}
