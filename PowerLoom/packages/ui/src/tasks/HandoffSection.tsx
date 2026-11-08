import { MarkdownText } from "../components/MarkdownText";
import type { MentionHrefs } from "../models/MentionHrefs";

// What a task was handed (user report 2026-10-29: a review task's steps said "the hand-off above", but the page showed
// only the task's own fields): the sender's package with its references, so the reviewer can open what it asks about.
export function HandoffSection({ text, hrefs }: { text: string | null; hrefs: MentionHrefs }) {
  if (!text) {
    return null;
  }

  return (
    <>
      <h2>Hand-off</h2>
      <MarkdownText text={text} hrefs={hrefs} />
    </>
  );
}
