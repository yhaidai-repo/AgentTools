import { STARTER_CODE_RULE_CATEGORIES, GENERAL_CATEGORY, conflictsWith, findSameCodeRule, findSimilarCodeRule, ruleStatement, type CodeRuleScope, type CodeRuleWording } from "@powerloom/core";
import { z } from "zod";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import type { CheckedRuleDraft } from "./models/CheckedRuleDraft";
import type { CodeRuleDraft } from "./models/CodeRuleDraft";
import type { KnownRule } from "./models/KnownRule";
import type { RuleCategory } from "./models/RuleCategory";
import type { RuleOrigin } from "./models/RuleOrigin";

const exampleInput = z.object({
  language: z.string().trim().describe("The code block's language, e.g. csharp, ts, sql; '' for plain text"),
  do: z.string().min(1).describe("What to write: a few lines of code"),
  dont: z.string().optional().describe("What not to write, when seeing the wrong form makes the rule clearer"),
});

export const ruleInput = z.object({
  rule: z.string().min(1).describe("One line, as an instruction for later reviews, plans and code (of this repo, or of every repo of the vault for global), e.g. \"Don't ask for paging on admin-only lists: they hold < 100 rows\". A rule the repo or this run has already: give its rule and applies_to word for word, and this source is added to it instead of a new rule"),
  applies_to: z.string().min(1).describe("Where it applies: paths, a layer, a kind of change; 'all' when everywhere"),
  reason: z.string().min(1).describe("Why, in one or two sentences"),
  category: z.string().trim().min(1).describe(`The section the rule goes under: one of ${STARTER_CODE_RULE_CATEGORIES.join(", ")}, a category the repo's notes already have, or a new one (then give category_reason)`),
  category_reason: z.string().trim().min(1).optional().describe("Only for a category that is not listed or in the notes: why none of the existing ones fits, in one sentence; it goes in the note"),
  scope: z.enum(["repo", "global"]).default("repo").describe("repo (default): this repo only. global: every repo of the vault, for a rule that holds in any codebase of the team"),
  example: exampleInput.optional().describe("A short Do (and Don't) code sample, only when one makes the rule clearer"),
});

export type RuleInput = z.infer<typeof ruleInput>;

// The rule as the run drafts it, or the problem the agent must fix. A rule that is already known (same rule and applies_to)
// is checked first: it takes the known rule's scope and category, so the commit adds its source there instead of a second
// rule, and needs no category of its own. Any other rule's category must be known in the note it goes to, or come with a reason.
export function draftOf(run: BetterReviewRun, recorded: RuleInput, origin: RuleOrigin): CodeRuleDraft | string {
  const input = withDefaults(recorded);
  const same = findSameCodeRule(knownRules(run, origin.source), { title: input.rule, appliesTo: input.applies_to });
  const category = same ? { category: same.category, categoryReason: null } : categoryOf(run, input, origin.source);

  if (typeof category === "string") {
    return category;
  }

  return { ...origin, rule: input.rule, appliesTo: input.applies_to, reason: input.reason, ...category, scope: same?.scope ?? input.scope, example: exampleOf(input) };
}

// A rule an earlier PowerLoom recorded (a run rebuilt from its log, before rules had a category and a scope) has neither: it is a General rule of
// the repo, as the tool's own defaults would have it.
function withDefaults(input: RuleInput): RuleInput {
  return { ...input, category: input.category?.trim() || GENERAL_CATEGORY, scope: input.scope ?? "repo" };
}

// The rule an input asks for, checked: the draft, or the problem the agent must fix (an unknown category without its
// reason, a rule worded almost like a known one). Neither when the input has no rule.
export function checkedDraft(run: BetterReviewRun, input: RuleInput | undefined, origin: RuleOrigin): CheckedRuleDraft {
  if (!input) {
    return { draft: null, problem: null };
  }

  const draft = draftOf(run, input, origin);
  const problem = typeof draft === "string" ? draft : similarRuleProblem(run, draft);

  return problem === null ? { draft: draft as CodeRuleDraft, problem: null } : { draft: null, problem };
}

// A rule worded almost like a known one, but not word for word: the agent either drops it or repeats the known wording,
// so the commit's same-rule match (code, not judgment) adds this source to that rule.
export function similarRuleProblem(run: BetterReviewRun, rule: CodeRuleDraft): string | null {
  const known = knownRules(run, rule.source);
  const wording = wordingOf(rule);
  const similar = findSameCodeRule(known, wording) ? null : findSimilarCodeRule(known, wording);

  return similar
    ? `${similar.ref} already says this ("${similar.title}", applies to: ${similar.appliesTo || "not given"}): leave the rule out, or give its rule and applies_to word for word to add this source to it.`
    : null;
}

// What the tool answers about the rule: the known rule it is (whose Source gets this one), or the known rules it may
// contradict, for the agent to confirm.
export function ruleNoteOf(run: BetterReviewRun, rule: CodeRuleDraft): string {
  const known = knownRules(run, rule.source);
  const same = findSameCodeRule(known, wordingOf(rule));

  if (same) {
    return `; the rule is ${same.ref}, so this source is added to it instead of a new rule`;
  }

  const conflicts = conflictsWith(ruleStatement({ id: "new", title: rule.rule }), known.map((entry) => ruleStatement({ id: entry.ref, title: entry.title })));
  const listed = conflicts.map((conflict) => `${conflict.second} ("${conflict.secondText}")`).join("; ");
  const where = rule.scope === "global" ? "global " : "";

  return `, with a ${where}${rule.kind} rule under ${rule.category}${listed ? `. It may contradict ${listed}: if it does, say which in your reply; a person settles it` : ""}`;
}

// The repo's and the vault's global active rules first, then the ones this run drafted from other sources: a new rule is
// compared with all of them.
function knownRules(run: BetterReviewRun, source: string): KnownRule[] {
  const stored = run.context!.rules.rules.filter((entry) => entry.active).map((entry) => ({ ref: entry.id, scope: entry.scope, category: entry.category, title: entry.title, appliesTo: entry.appliesTo }));
  const drafted = run.draft.rules.filter((draft) => draft.source !== source).map((draft) => ({ ref: `the rule from ${draft.source}`, scope: draft.scope, category: draft.category, ...wordingOf(draft) }));

  return [...stored, ...drafted];
}

function wordingOf(rule: CodeRuleDraft): CodeRuleWording {
  return { title: rule.rule, appliesTo: rule.appliesTo };
}

function exampleOf(input: RuleInput): CodeRuleDraft["example"] {
  return input.example ? { language: input.example.language, do: input.example.do, dont: input.example.dont?.trim() ? input.example.dont : null } : null;
}

// A listed category, or one the note the rule goes to (or this run's drafts for it) already has, keeps that spelling; any other
// is new in that note and needs its reason, which the note then carries.
function categoryOf(run: BetterReviewRun, input: RuleInput, source: string): RuleCategory | string {
  const known = knownCategories(run, input.scope, source);
  const match = known.find((name) => name.toLowerCase() === input.category.toLowerCase());

  if (match) {
    return { category: match, categoryReason: null };
  }

  return input.category_reason
    ? { category: input.category, categoryReason: input.category_reason }
    : `"${input.category}" isn't a category yet. Use one of ${known.join(", ")}, or give category_reason: why none of them fits.`;
}

function knownCategories(run: BetterReviewRun, scope: CodeRuleScope, source: string): string[] {
  const noted = run.context!.rules.rules.filter((rule) => rule.scope === scope).map((rule) => rule.category);
  const drafted = run.draft.rules.filter((draft) => draft.scope === scope && draft.source !== source).map((draft) => draft.category);

  return [...new Set([...STARTER_CODE_RULE_CATEGORIES, GENERAL_CATEGORY, ...noted, ...drafted])];
}
