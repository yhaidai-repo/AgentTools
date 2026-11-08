import type { BatchSplit } from "./models/BatchSplit";

// `GO` is the client tools' batch separator, not T-SQL: a line of its own (a trailing -- comment is fine).
const GO_LINE = /[ \t]*GO[ \t]*(?:--[^\r\n]*)?(?=\r?\n|$)\r?\n?/iy;
const GO_WITH_COUNT = /[ \t]*GO[ \t]+\d+/iy;

// The script's batches in order, split at the `GO` lines that are code: one inside a string, a quoted name or a
// comment stays where it is. Empty batches are dropped.
export function splitBatches(script: string): BatchSplit {
  const batches: string[] = [];
  let start = 0;
  let index = 0;

  while (index < script.length) {
    const separator = isLineStart(script, index) ? separatorAt(script, index) : null;

    if (separator === "counted") {
      return { ok: false, message: "GO with a count isn't supported: write the batch out as many times as it should run." };
    }

    if (separator === null) {
      index = tokenEnd(script, index);
      continue;
    }

    batches.push(script.slice(start, index));
    index += separator;
    start = index;
  }

  batches.push(script.slice(start));

  return { ok: true, batches: batches.filter((batch) => batch.trim().length > 0) };
}

function isLineStart(script: string, index: number): boolean {
  return index === 0 || script[index - 1] === "\n";
}

// The length of the GO line at the index, "counted" for `GO 5`, or null when the line is something else.
function separatorAt(script: string, index: number): number | "counted" | null {
  GO_WITH_COUNT.lastIndex = index;

  if (GO_WITH_COUNT.test(script)) {
    return "counted";
  }

  GO_LINE.lastIndex = index;

  const match = GO_LINE.exec(script);

  return match ? match[0].length : null;
}

// Where the token starting at the index ends: a comment, a string or a quoted name whole, or one character.
function tokenEnd(script: string, index: number): number {
  const pair = script.slice(index, index + 2);

  if (pair === "--") {
    return lineEnd(script, index);
  }

  if (pair === "/*") {
    return blockCommentEnd(script, index);
  }

  const closing = CLOSING[script[index]];

  return closing ? quotedEnd(script, index, closing) : index + 1;
}

const CLOSING: Record<string, string | undefined> = { "'": "'", '"': '"', "[": "]" };

function lineEnd(script: string, index: number): number {
  const newline = script.indexOf("\n", index);

  return newline === -1 ? script.length : newline;
}

// Block comments nest in T-SQL; an unclosed one runs to the end.
function blockCommentEnd(script: string, index: number): number {
  let depth = 1;
  let cursor = index + 2;

  while (cursor < script.length && depth > 0) {
    const pair = script.slice(cursor, cursor + 2);
    depth += pair === "/*" ? 1 : pair === "*/" ? -1 : 0;
    cursor += pair === "/*" || pair === "*/" ? 2 : 1;
  }

  return cursor;
}

// A doubled closing character is part of the value; an unclosed quote runs to the end.
function quotedEnd(script: string, index: number, closing: string): number {
  let cursor = index + 1;

  while (cursor < script.length) {
    if (script[cursor] === closing && script[cursor + 1] === closing) {
      cursor += 2;
    } else if (script[cursor] === closing) {
      return cursor + 1;
    } else {
      cursor++;
    }
  }

  return cursor;
}
