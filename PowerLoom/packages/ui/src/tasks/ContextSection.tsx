import { MarkdownText } from "../components/MarkdownText";
import type { MentionHrefs } from "../models/MentionHrefs";

// The hand-off package a question or human task keeps apart from its own text (`data.handoffContext`): written for the
// next agent, so it is collapsed under the item's template text and a person opens it only when they want what the
// question rests on.
export function ContextSection({ text, hrefs }: { text: string | null; hrefs: MentionHrefs }) {
  if (!text) {
    return null;
  }

  return (
    <details className="item-context">
      <summary>Context</summary>
      <MarkdownText text={text} hrefs={hrefs} />
    </details>
  );
}
