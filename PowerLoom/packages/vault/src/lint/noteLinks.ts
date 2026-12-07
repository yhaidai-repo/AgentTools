import type { WikiLink } from "../models/WikiLink";
import { parseWikiLinks } from "../review/wikiLinks";

// A table cell writes `[[note\|label]]`, which leaves the escaping backslash on the target or the heading.
const CELL_ESCAPE = /\\+$/;

export function noteLinks(path: string, content: string): WikiLink[] {
  return parseWikiLinks(path, content).map((link) => ({
    ...link,
    target: link.target.replace(CELL_ESCAPE, ""),
    heading: link.heading?.replace(CELL_ESCAPE, "") ?? null,
  }));
}
