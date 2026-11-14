import { registerKindOf } from "@powerloom/vault";
import { posix } from "node:path";

// The folder of the docs vault the tech-writer never writes: the drafts it merges (deleted by the app on success).
const PROTECTED_FOLDERS = ["draft"];

// Why the tech-writer may not write this path (null = it may): a Markdown note inside a project folder of the docs vault,
// never a root file (AGENTS.md, index…), never draft/, never a register (known issues, open questions, facts), never outside
// the vault. A register record is added after the user's yes (a finding the user submits, fact_propose), so a note written
// straight into one would be a record nobody confirmed.
export function notePathProblem(path: string): string | null {
  const normalized = posix.normalize(path.replaceAll("\\", "/"));
  const [folder, ...rest] = normalized.split("/");

  if (normalized.startsWith("/") || normalized.startsWith("..") || !normalized.endsWith(".md")) {
    return `"${path}" must be a .md path inside the docs vault, relative to its root (e.g. shop/feature/note.md).`;
  }

  if (rest.length === 0) {
    return `"${path}" is a root file of the vault; write notes inside a project folder.`;
  }

  if (registerKindOf(normalized) !== null) {
    return `"${path}" is a register: records are added after the user's yes (record_finding, fact_propose), never written as a note.`;
  }

  return PROTECTED_FOLDERS.includes(folder) ? `"${path}" is in ${folder}/, which the tech-writer never writes.` : null;
}

export function normalizeNotePath(path: string): string {
  return posix.normalize(path.replaceAll("\\", "/"));
}
