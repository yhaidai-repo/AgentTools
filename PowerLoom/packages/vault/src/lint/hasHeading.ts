import { unfencedLines } from "./noteContent";

const HEADING = /^#{1,6}\s+(.*)$/;
// Obsidian leaves these out of the heading part of a link.
const NOT_IN_ANCHORS = /%%|[#|^:[\]\\]/g;
const RECORD_ID = /^[a-z]+-\d+$/;

// `anchor` is a link's part after `#`; `A#B` names a heading B under A, and `^id` a block, which is not checked.
export function hasHeading(content: string, anchor: string): boolean {
  if (anchor.startsWith("^")) {
    return true;
  }

  const headings = unfencedLines(content).map(({ text }) => HEADING.exec(text)?.[1]).filter((heading) => heading !== undefined).map(comparable);

  return anchor.split("#").map(comparable).every((part) => headings.some((heading) => isNamedBy(heading, part)));
}

// Register records are linked by their id alone (`[[x-known-issues#KI-001]]`), the vault's rule; a closed record's
// heading starts with `[RESOLVED]`, so such a link to it is broken.
function isNamedBy(heading: string, part: string): boolean {
  return heading === part || (RECORD_ID.test(part) && heading.startsWith(`${part} `));
}

function comparable(text: string): string {
  return text.replace(NOT_IN_ANCHORS, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
