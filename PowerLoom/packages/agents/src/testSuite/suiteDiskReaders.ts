import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ListFolder } from "@powerloom/core";

// How the suite's notes are read from the run's vault folder: a note's text (null when missing) and a folder's entries (empty when missing).
// Core's `diskReaders` does the same but isn't exported yet; replace this with it when core exports it.
export function suiteDiskReaders(root: string): { read: (path: string) => Promise<string | null>; list: ListFolder } {
  return {
    read: (path) => readFile(join(root, path), "utf8").catch(() => null),
    list: (folder) => readdir(join(root, folder)).catch(() => []),
  };
}
