import type { CodeRule } from "../models/CodeRule";
import type { SkillRuleCoverage } from "../models/SkillRuleCoverage";

// "(RV-005)", "RV-014, GR-026" and ranges such as "RV-021 to RV-025".
const CITATION = /\b(RV|GR)-(\d+)(?:\s*(?:to|–|—|\.\.)\s*(?:(?:RV|GR)-)?(\d+))?/g;
// A longer "range" is a typo, not a citation of every rule in between.
const MAX_RANGE = 50;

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

function citedNumbers(first: number, last: number | null): number[] {
  const isRange = last !== null && last > first && last - first <= MAX_RANGE;

  return isRange ? Array.from({ length: last - first + 1 }, (_, index) => first + index) : [first];
}

function ruleId(prefix: string, number: number): string {
  return `${prefix}-${String(number).padStart(3, "0")}`;
}
