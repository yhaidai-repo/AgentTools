import type { CodeRuleWording } from "../models/CodeRuleWording";
import type { GlobalRepeat } from "../models/GlobalRepeat";
import { textSimilarity } from "../textSimilarity";

// Rules are short instructions; a title this close to another one's says the same thing again, maybe for another scope.
const SIMILAR_TITLE = 0.6;

// The same rule: the instruction and its scope read the same once case, punctuation and spacing are set aside. Code
// decides this, so the same lesson taken from several threads becomes one rule with several sources.
export function findSameCodeRule<T extends CodeRuleWording>(rules: T[], wording: CodeRuleWording): T | null {
  const key = ruleKey(wording);

  return rules.find((rule) => ruleKey(rule) === key) ?? null;
}

// A rule worded almost like this one but not the same: the caller asks for the exact wording or for no rule.
export function findSimilarCodeRule<T extends CodeRuleWording>(rules: T[], wording: CodeRuleWording): T | null {
  return rules.find((rule) => textSimilarity(rule.title, wording.title) >= SIMILAR_TITLE) ?? null;
}

// Active rules that are the same rule, in the order the note lists them; the first of each group is the one to keep.
export function sameRuleGroups<T extends CodeRuleWording>(rules: T[]): T[][] {
  const groups = new Map<string, T[]>();

  for (const rule of rules) {
    groups.set(ruleKey(rule), [...(groups.get(ruleKey(rule)) ?? []), rule]);
  }

  return [...groups.values()].filter((group) => group.length > 1);
}

// Repo rules that repeat or overlap an active global rule: the same instruction and applies-to, or a title this close to it
// for the same applies-to. A global rule is never repeated in a repo's note, so each one is to be retired or trimmed.
export function repeatedGlobalRules<T extends CodeRuleWording & { id: string }>(repoRules: T[], globalRules: T[]): GlobalRepeat[] {
  return repoRules.flatMap((repo) => {
    const exact = globalRules.find((global) => ruleKey(global) === ruleKey(repo));
    const overlap = globalRules.find((global) => normalised(global.appliesTo) === normalised(repo.appliesTo) && textSimilarity(global.title, repo.title) >= SIMILAR_TITLE);
    const global = exact ?? overlap;

    return global ? [{ id: repo.id, title: repo.title, globalId: global.id, globalTitle: global.title, exact: exact !== undefined }] : [];
  });
}

function ruleKey(wording: CodeRuleWording): string {
  return `${normalised(wording.title)}|${normalised(wording.appliesTo)}`;
}

function normalised(text: string): string {
  return text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim();
}
