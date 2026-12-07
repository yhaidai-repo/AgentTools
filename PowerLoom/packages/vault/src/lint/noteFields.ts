import type { NoteField } from "../models/NoteField";
import { frontmatterBlock, hasFrontmatter } from "../review/noteText";
import { parseKeyLine, unquoted } from "./yamlLine";

const LIST_ITEM = /^\s*-\s+(.*)$/;
const SINGLE_WIKI_LINK = /^\[\[[^[\]]*\]\]$/;
const INLINE_ITEM = /"[^"]*"|'[^']*'|[^,]+/g;

// A note's frontmatter by key, its content already normalised; null when the note has none.
export function readNoteFields(content: string): Map<string, NoteField> | null {
  if (!hasFrontmatter(content)) {
    return null;
  }

  const lines = frontmatterBlock(content).split("\n");
  const fields = lines.map((line, index) => noteField(line, lines.slice(index + 1), index + 2));

  return new Map(fields.filter((entry) => entry !== null));
}

function noteField(line: string, following: string[], lineNumber: number): [string, NoteField] | null {
  const parsed = parseKeyLine(line);

  if (!parsed) {
    return null;
  }

  const values = parsed.value ? scalarOrInlineList(parsed.value) : blockList(following);

  return [parsed.key, { values: values.map((value) => unquoted(value.trim())).filter(Boolean), line: lineNumber }];
}

function scalarOrInlineList(value: string): string[] {
  const isList = value.startsWith("[") && value.endsWith("]") && !SINGLE_WIKI_LINK.test(value);

  return isList ? (value.slice(1, -1).match(INLINE_ITEM) ?? []) : [value];
}

function blockList(following: string[]): string[] {
  const end = following.findIndex((line) => !LIST_ITEM.test(line));
  const items = end < 0 ? following : following.slice(0, end);

  return items.map((line) => LIST_ITEM.exec(line)![1]);
}
