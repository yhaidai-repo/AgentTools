import type { ReviewRuleWording } from "../models/ReviewRuleWording";
import { textSimilarity } from "../textSimilarity";

// Rules are short instructions; a title this close to another one's says the same thing again, maybe for another scope.
const SIMILAR_TITLE = 0.6;

// The same rule: the instruction and its scope read the same once case, punctuation and spacing are set aside. Code
// decides this, so the same lesson taken from several threads becomes one rule with several sources.
export function findSameReviewRule<T extends ReviewRuleWording>(rules: T[], wording: ReviewRuleWording): T | null {
  const key = ruleKey(wording);

  return rules.find((rule) => ruleKey(rule) === key) ?? null;
}

// A rule worded almost like this one but not the same: the caller asks for the exact wording or for no rule.
export function findSimilarReviewRule<T extends ReviewRuleWording>(rules: T[], wording: ReviewRuleWording): T | null {
  return rules.find((rule) => textSimilarity(rule.title, wording.title) >= SIMILAR_TITLE) ?? null;
}

// Active rules that are the same rule, in the order the note lists them; the first of each group is the one to keep.
export function sameRuleGroups<T extends ReviewRuleWording>(rules: T[]): T[][] {
  const groups = new Map<string, T[]>();

  for (const rule of rules) {
    groups.set(ruleKey(rule), [...(groups.get(ruleKey(rule)) ?? []), rule]);
  }

  return [...groups.values()].filter((group) => group.length > 1);
}

function ruleKey(wording: ReviewRuleWording): string {
  return `${normalised(wording.title)}|${normalised(wording.appliesTo)}`;
}

function normalised(text: string): string {
  return text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim();
}
