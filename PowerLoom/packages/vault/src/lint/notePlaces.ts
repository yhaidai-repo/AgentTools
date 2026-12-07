import { posix } from "node:path";
import { isHiddenPath } from "../review/protectedNotes";

// The vault's own rule, entry and log files at its root: they are no notes of the frontmatter schema.
const ROOT_FILES = ["agents.md", "claude.md", "powerloom.md", "index.md", "www-log.md", "release-notes.md"];

export function isInDependencyFolder(path: string): boolean {
  return path.split("/").includes("node_modules");
}

// The instruction files hold the rules themselves, with templates and quoted examples: never linted as notes.
const INSTRUCTION_FILES = ["agents.md", "claude.md", "powerloom.md"];

// Markdown outside the dot folders (.handoff, .trash, .claude, ...), installed packages and the instruction files.
export function isLintedPath(path: string): boolean {
  return path.toLowerCase().endsWith(".md") && !isHiddenPath(path) && !isInDependencyFolder(path) && !isInstructionFile(path);
}

function isInstructionFile(path: string): boolean {
  return INSTRUCTION_FILES.includes(path.toLowerCase());
}

export function isDraftPath(path: string): boolean {
  return path.toLowerCase().startsWith("draft/");
}

export function isRootFile(path: string): boolean {
  return ROOT_FILES.includes(path.toLowerCase());
}

export function noteName(path: string): string {
  return posix.basename(path).replace(/\.md$/i, "");
}

// `<key>/<feature>/<key>-<feature>.md` of the note's own folder; null outside a feature folder.
export function hubPathOf(path: string): string | null {
  const parts = path.split("/");

  if (parts.length < 3 || isDraftPath(path)) {
    return null;
  }

  return `${posix.dirname(path)}/${parts[0]}-${parts.at(-2)}.md`;
}

export function isHubPath(path: string): boolean {
  return hubPathOf(path)?.toLowerCase() === path.toLowerCase();
}
