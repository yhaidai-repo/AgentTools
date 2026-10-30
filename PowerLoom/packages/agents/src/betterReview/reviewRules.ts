import { findSameReviewRule, parseReviewRules, ruleNumber, type ReviewRule } from "@powerloom/core";
import type { AppendedReviewRules } from "./models/AppendedReviewRules";
import type { ReviewRuleDraft } from "./models/ReviewRuleDraft";

const SOURCE_LINE = /^- Source:[ \t]*(.*)$/m;
const RUN_SUFFIX = / \(RUN-\d+\)$/;

// The note with what the drafts add, each in turn: a draft that is the same rule as an active one (same rule and
// applies_to, the drafts before it included) adds its source to that rule; any other gets the next free id (never
// reused). A missing note starts from its header. Code decides the match, so one lesson taken from several threads stays
// one rule (five copies of one lesson came from one run once).
export function appendReviewRules(noteText: string | null, repoName: string, drafts: ReviewRuleDraft[], today: string, identities: string[] = []): AppendedReviewRules {
  const original = (noteText ?? header(repoName, today)).trimEnd();
  let text = original;
  const ids: string[] = [];

  for (const [index, draft] of drafts.entries()) {
    const added = addRule(text, draft, today, identities[index] ?? "");

    text = added.text;
    ids.push(added.id);
  }

  const rewrite = !text.startsWith(original);
  const suffix = rewrite || text === original ? "" : `${noteText === null ? original : ""}${text.slice(original.length)}\n`;

  return { text: `${text}\n`, ids, suffix, rewrite };
}

// A draft already published (its identity marker is in a rule) keeps that rule's id, so a retried publication adds nothing.
function addRule(text: string, draft: ReviewRuleDraft, today: string, identity: string): { text: string; id: string } {
  const marker = identity ? `<!-- powerloom-rule:${identity} -->` : "";
  const rules = parseReviewRules(text);
  const published = marker ? rules.find((rule) => rule.text.includes(marker)) : undefined;

  if (published) {
    return { text, id: published.id };
  }

  const same = findSameReviewRule(rules.filter((rule) => rule.active), { title: oneLine(draft.rule), appliesTo: oneLine(draft.appliesTo) });

  return same ? { text: withSource(text, same, draft.source, marker), id: same.id } : withNewRule(text, rules, draft, today, marker);
}

function withNewRule(text: string, rules: ReviewRule[], draft: ReviewRuleDraft, today: string, marker: string): { text: string; id: string } {
  const id = `RV-${String(Math.max(0, ...rules.map((rule) => ruleNumber(rule.id))) + 1).padStart(3, "0")}`;

  return { text: `${text}\n\n${renderRule(id, draft, today)}${marker ? `\n${marker}` : ""}`, id };
}

function withSource(text: string, rule: ReviewRule, source: string, marker: string): string {
  const start = text.indexOf(rule.text);
  const updated = `${sourceAdded(rule.text, oneLine(source))}${marker ? `\n${marker}` : ""}`;

  return `${text.slice(0, start)}${updated}${text.slice(start + rule.text.length)}`;
}

// The thread is listed once, whichever run met it.
function sourceAdded(ruleText: string, source: string): string {
  const line = SOURCE_LINE.exec(ruleText);

  if (!line) {
    return `${ruleText}\n- Source: ${source}`;
  }

  if (listedSources(line[1]).includes(source.replace(RUN_SUFFIX, ""))) {
    return ruleText;
  }

  return ruleText.replace(line[0], () => `${line[0]}; ${source}`);
}

function listedSources(sourceLine: string): string[] {
  return sourceLine.split(";").map((source) => source.trim().replace(RUN_SUFFIX, ""));
}

function header(repoName: string, today: string): string {
  return [
    "---",
    `title: Review rules – ${repoName}`,
    "type: register",
    "audience: [dev, agent]",
    "status: current",
    `last_verified: ${today}`,
    "tags: [review-rules, code-review]",
    "---",
    `# Review rules – ${repoName}`,
    "",
    `What every review of ${repoName} follows. Better Review adds a **decision** when you decline a fix and it accepts your reason, and a **lesson** when another reviewer caught something it missed; the same rule learned again gets the new thread in its Source.`,
    "Edit a rule here as you like; retire one with `[RESOLVED]` in its heading or `> **Retired**` as its status line.",
  ].join("\n");
}

function renderRule(id: string, draft: ReviewRuleDraft, today: string): string {
  return [
    `## ${id} ${oneLine(draft.rule)}`,
    `> **Active** · ${draft.kind} · Created: ${today}`,
    `- Applies to: ${oneLine(draft.appliesTo)}`,
    `- Why: ${oneLine(draft.reason)}`,
    `- Source: ${oneLine(draft.source)}`,
    `- Quote: ${oneLine(draft.sourceText)}`,
  ].join("\n");
}

function oneLine(text: string): string {
  return text.trim().replaceAll(/\s*\n\s*/g, " ");
}
