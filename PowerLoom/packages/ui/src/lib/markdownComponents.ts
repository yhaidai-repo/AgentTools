import { createElement, type ReactNode } from "react";
import { hasInspectorBlock } from "@powerloom/core/src/inspection/inspectionReportText";
import { MarkdownLink } from "../components/MarkdownLink";

type Components = Record<string, (props: any) => ReactNode>;

// The renderers of every markdown view. The text of an Inspector's result comes from a hostile file: it is shown with no live link and no image (a link is a
// phishing address, an image a tracking beacon), whatever markdown got through.
export function markdownComponents(text: string | null | undefined, extra: Components = {}): Components {
  if (hasInspectorBlock(text ?? "")) {
    return { ...extra, a: ({ children }) => createElement("span", null, children), img: ({ alt }) => createElement("span", null, alt ? `[image: ${alt}]` : "[image]") };
  }

  return { a: MarkdownLink, ...extra };
}
