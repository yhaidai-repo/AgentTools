import { readdir } from "node:fs/promises";
import { relative, join } from "node:path";
import { isHiddenPath } from "@powerloom/vault";
import type { NoteExists } from "../testSuite/testSuiteCheck";

const SEPARATOR = /[\\]/g;

// Which notes a vault has, as a `[[link]]` or a vault path resolves them (by name anywhere, or by path; case and `.md` set aside): file names only, no note is read.
export async function vaultNoteExists(root: string): Promise<NoteExists> {
  const entries = await readdir(root, { withFileTypes: true, recursive: true }).catch(() => []);
  const paths = entries.filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)).replace(SEPARATOR, "/")).filter((path) => !isHiddenPath(path));
  const keys = new Set(paths.flatMap((path) => keysOf(path)));

  return (target) => keys.has(keyOf(target));
}

// Obsidian resolves a link by name or by any trailing part of the path: a/b/c, b/c and c.
function keysOf(path: string): string[] {
  const parts = path.split("/");

  return parts.map((_, index) => keyOf(parts.slice(index).join("/")));
}

function keyOf(target: string): string {
  return target.trim().replace(SEPARATOR, "/").replace(/\.md$/i, "").toLowerCase();
}
