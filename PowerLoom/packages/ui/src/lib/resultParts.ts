import type { ResultParts } from "../models/ResultParts";

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}\s/;
const DETAILS_HEADING = /^\s{0,3}##\s+Details\s*$/i;

/** A result's Markdown split for reading: at its "## Details" heading when it has one (what write_result's `details` stores; the heading itself is dropped), else the first block (up to the first blank line outside a code fence) is the summary and the rest the details. A heading alone is no summary, so the block after it comes along. */
export function resultParts(body: string): ResultParts {
  const lines = body.trim().split(/\r?\n/);
  const heading = detailsHeadingAt(lines);

  return heading === -1 ? splitAtFirstBlock(lines) : { summary: lines.slice(0, heading).join("\n").trim(), details: lines.slice(heading + 1).join("\n").trim() };
}

function splitAtFirstBlock(lines: readonly string[]): ResultParts {
  const first = blockEnd(lines, 0);
  const end = isHeadingOnly(lines.slice(0, first)) ? blockEnd(lines, skipBlank(lines, first)) : first;

  return { summary: lines.slice(0, end).join("\n").trim(), details: lines.slice(end).join("\n").trim() };
}

function detailsHeadingAt(lines: readonly string[]): number {
  let inFence = false;

  for (let index = 0; index < lines.length; index++) {
    inFence = FENCE.test(lines[index]) ? !inFence : inFence;

    if (!inFence && DETAILS_HEADING.test(lines[index])) {
      return index;
    }
  }

  return -1;
}

function isHeadingOnly(block: readonly string[]): boolean {
  return block.length > 0 && block.every((line) => HEADING.test(line));
}

function skipBlank(lines: readonly string[], from: number): number {
  const next = lines.findIndex((line, index) => index >= from && line.trim() !== "");

  return next === -1 ? lines.length : next;
}

// The index of the line that ends the block starting at `from`: the first blank line outside a fence, or the end.
function blockEnd(lines: readonly string[], from: number): number {
  let inFence = false;

  for (let index = from; index < lines.length; index++) {
    inFence = FENCE.test(lines[index]) ? !inFence : inFence;

    if (!inFence && lines[index].trim() === "" && index > from) {
      return index;
    }
  }

  return lines.length;
}
