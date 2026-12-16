import type { PageRef } from "../models/PageRef";
import { pageRefLabel } from "./pageRefLabel";
import { pageRefsOfJson } from "./pageRefsOfJson";
import { pageRefsOfText } from "./pageRefsOfText";

export const MAX_PAGE_LINKS = 30;

// The pages of the ids a tool result names: those its JSON keys carry and the RUN-n, FX-n and PBI-n written in the text,
// each once, in order of appearance.
export function pageRefsOf(text: string): PageRef[] {
  const refs = [...pageRefsOfJson(text), ...pageRefsOfText(text)];
  const unique = new Map(refs.map((ref) => [pageRefLabel(ref), ref]));

  return [...unique.values()].slice(0, MAX_PAGE_LINKS);
}
