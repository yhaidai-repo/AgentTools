import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ReadNote } from "../models/ReadNote";
import type { ListFolder } from "./readTestCases";

/** The two ways `readTestCaseFiles` reads a vault folder on disk: a note's text (null when missing) and a folder's entries (empty when missing). */
export interface DiskReaders {
  read: ReadNote;
  list: ListFolder;
}

export function diskReaders(root: string): DiskReaders {
  return {
    read: (path) => readFile(join(root, path), "utf8").catch(() => null),
    list: (folder) => readdir(join(root, folder)).catch(() => []),
  };
}
