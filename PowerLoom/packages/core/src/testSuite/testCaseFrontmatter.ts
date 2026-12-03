export interface TestCaseFrontmatter {
  title: string | null;
  repo: string | null;
  feature: string | null;
  featureNotes: string[];
}

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const MAX_FEATURE_NOTES = 5;

// The few frontmatter fields the reader needs: `repo`, `feature`, `title`, and `feature_notes: ["a.md", "b.md"]` (quoted by the writer; a person may
// leave the quotes out or write the list as lines).
export function parseTestCaseFrontmatter(note: string): TestCaseFrontmatter {
  const block = FRONTMATTER.exec(note)?.[1] ?? "";

  return {
    title: scalar(block, "title"),
    repo: scalar(block, "repo"),
    feature: scalar(block, "feature"),
    featureNotes: featureNotes(block),
  };
}

function scalar(block: string, name: string): string | null {
  const value = new RegExp(`^${name}:[ \\t]*([^\\r\\n]*)`, "m").exec(block)?.[1]?.trim();

  return value ? unquoted(value) : null;
}

function featureNotes(block: string): string[] {
  const inline = /^feature_notes:[ \t]*\[([^\]\r\n]*)\]/m.exec(block)?.[1];

  return (inline === undefined ? listLines(block) : inline.split(",")).map((item) => unquoted(item.trim())).filter((item) => item.length > 0).slice(0, MAX_FEATURE_NOTES);
}

function listLines(block: string): string[] {
  const list = /^feature_notes:[ \t]*\r?\n((?:[ \t]*- [^\r\n]*\r?\n?)+)/m.exec(block)?.[1] ?? "";

  return list.split(/\r?\n/).map((line) => line.replace(/^[ \t]*- /, ""));
}

function unquoted(value: string): string {
  return value.replace(/^(["'])(.*)\1$/, "$2");
}
