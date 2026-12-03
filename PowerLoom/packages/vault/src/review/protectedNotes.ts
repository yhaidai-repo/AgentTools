import { registerKindOf } from "../registers/maintenanceRecords";

// The tech-writer owns draft/: drafts are merged and deleted there.
const DRAFT_FOLDER = "draft";
// PowerLoom's API writes the saved test cases (`test-cases/<repo>/<feature>.md`); the notes are its records, not prose for the review to prune or relink.
const TEST_CASES_FOLDER = "test-cases";

// Dot folders (.obsidian, .usage, .trash, .git) are no notes: Obsidian, VaultUsage and the trash keep them.
export function isHiddenPath(path: string): boolean {
  return path.split("/").some((part) => part.startsWith("."));
}

// Notes the vault review never offers or removes: root files (AGENTS.md, CLAUDE.md, index.md, www-log.md), drafts, and a
// project's own `<key>/<key>-*.md` (index, registers, glossary, repos), and the saved test cases (`test-cases/**`). Agents load them without a tool call, so the usage
// log never counts them (VaultUsage limits).
// Case does not count: on a case-insensitive disk `Shop/Shop-Facts.md` is the register.
export function isProtectedNote(path: string): boolean {
  const parts = path.toLowerCase().split("/");

  if (parts.length === 1 || parts[0] === DRAFT_FOLDER || parts[0] === TEST_CASES_FOLDER) {
    return true;
  }

  return parts.length === 2 && parts[1].startsWith(`${parts[0]}-`);
}

// Notes whose links the vault review may fix: all but root files (the vault's rules), drafts (the tech-writer's), the saved test cases (the API's) and a project's facts
// register, whose claims are the user's confirmed text: no link fix, link repoint or record-link rewrite may change a fact's line.
export function isLinkEditable(path: string): boolean {
  const parts = path.toLowerCase().split("/");

  return parts.length > 1 && parts[0] !== DRAFT_FOLDER && parts[0] !== TEST_CASES_FOLDER && registerKindOf(path) !== "facts";
}
