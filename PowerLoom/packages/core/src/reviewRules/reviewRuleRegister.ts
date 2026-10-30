import type { ReviewRule } from "../models/ReviewRule";

const RULES_FOLDER = "review-rules";
export const RULE_HEADING = /^## (\[RESOLVED\] )?(RV-(\d+))\b[ \t]*(.*)$/gm;
const STATUS_LINE = /^> \*\*(\w+)\*\*/m;
const APPLIES_TO_LINE = /^- Applies to:[ \t]*(.*)$/m;
const ACTIVE = "active";

// The project rules of one repo (user decision 2026-10-16): a register note in the vault, `review-rules/<repo>.md`.
// Better Review reads it at the start of every review of the repo and appends what a run learned; the user edits or
// retires a rule in the note (`[RESOLVED]` in the heading, or a status other than Active).
export function reviewRulesPath(repoName: string): string {
  return `${RULES_FOLDER}/${repoName.replaceAll(/[^A-Za-z0-9._-]+/g, "-")}.md`;
}

export function parseReviewRules(noteText: string): ReviewRule[] {
  const headings = [...noteText.matchAll(RULE_HEADING)];

  return headings.map((heading, index) => {
    const text = noteText.slice(heading.index, headings[index + 1]?.index).trim();
    const status = STATUS_LINE.exec(text)?.[1]?.toLowerCase() ?? ACTIVE;
    const appliesTo = APPLIES_TO_LINE.exec(text)?.[1]?.trim() ?? "";

    return { id: heading[2], title: heading[4].trim(), appliesTo, active: heading[1] === undefined && status === ACTIVE, text };
  });
}

export function ruleNumber(id: string): number {
  return Number(id.replace(/^RV-/, ""));
}
