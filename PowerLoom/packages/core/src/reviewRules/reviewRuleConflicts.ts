import type { ReviewRule } from "../models/ReviewRule";
import type { ReviewRuleConflict } from "../models/ReviewRuleConflict";
import type { RuleStatement } from "../models/RuleStatement";
import { significantWords } from "../textSimilarity";

// A statement that forbids or relaxes something ("don't ask for braces", "no HTTP codes"); one without these asks for it.
const NEGATION = /\b(?:don'?t|do not|never|no|not|without|avoid|ignore)\b/gi;
// Two shared words are often generic ("order", "same"); measured on a real register and skill (2026-10-30).
const MIN_SHARED_WORDS = 3;
const MIN_OVERLAP = 0.3;
// A word in more than this share of the statements is the register's common vocabulary (the repo's name, "code", "PR"),
// not a topic.
const COMMON_SHARE = 0.2;
const MAX_CONFLICTS = 20;

type Scored = { conflict: ReviewRuleConflict; overlap: number };

// Candidate contradictions: two statements on the same topic (shared uncommon words) where one is negative and the other
// isn't. Word overlap can't read meaning, so these are candidates for a person or the agent to confirm.
export function reviewRuleConflicts(statements: RuleStatement[]): ReviewRuleConflict[] {
  const topics = topicWordsOf(statements);
  const pairs = statements.flatMap((first, index) => statements.slice(index + 1).map((second) => conflictOf(first, second, topics)));

  return ranked(pairs);
}

// The candidates for one new statement, e.g. a rule a review is about to add.
export function conflictsWith(candidate: RuleStatement, others: RuleStatement[]): ReviewRuleConflict[] {
  const topics = topicWordsOf([candidate, ...others]);

  return ranked(others.map((other) => conflictOf(candidate, other, topics)));
}

export function ruleStatement(rule: Pick<ReviewRule, "id" | "title">): RuleStatement {
  return { ref: rule.id, text: rule.title, cites: [], fromSkill: false };
}

function topicWordsOf(statements: RuleStatement[]): Map<RuleStatement, Set<string>> {
  const words = statements.map((statement) => significantWords(statement.text.replaceAll(NEGATION, " ")));
  const frequency = new Map<string, number>();

  for (const word of words.flatMap((set) => [...set])) {
    frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }

  const common = Math.max(MIN_SHARED_WORDS, statements.length * COMMON_SHARE);

  return new Map(statements.map((statement, index) => [statement, new Set([...words[index]].filter((word) => frequency.get(word)! <= common))]));
}

function conflictOf(first: RuleStatement, second: RuleStatement, topics: Map<RuleStatement, Set<string>>): Scored | null {
  if (!comparable(first, second) || isNegative(first) === isNegative(second)) {
    return null;
  }

  const firstWords = topics.get(first)!;
  const secondWords = topics.get(second)!;
  const shared = [...firstWords].filter((word) => secondWords.has(word));
  const overlap = shared.length / Math.max(1, Math.min(firstWords.size, secondWords.size));
  const conflict = { first: first.ref, firstText: first.text, second: second.ref, secondText: second.text, sharedWords: shared };

  return shared.length >= MIN_SHARED_WORDS && overlap >= MIN_OVERLAP ? { conflict, overlap } : null;
}

// A skill line restating a rule cites it; two lines of one skill are the skill's own business.
function comparable(first: RuleStatement, second: RuleStatement): boolean {
  return !(first.fromSkill && second.fromSkill) && !first.cites.includes(second.ref) && !second.cites.includes(first.ref);
}

function isNegative(statement: RuleStatement): boolean {
  return new RegExp(NEGATION.source, "i").test(statement.text);
}

function ranked(pairs: (Scored | null)[]): ReviewRuleConflict[] {
  return pairs
    .filter((pair): pair is Scored => pair !== null)
    .sort((left, right) => right.overlap - left.overlap)
    .slice(0, MAX_CONFLICTS)
    .map((pair) => pair.conflict);
}
