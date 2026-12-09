import { lstatSync, readdirSync, readFileSync, type Stats } from "node:fs";
import { join } from "node:path";
import { containsSecret, isSecretFileName, MAX_SCANNED_BYTES } from "../secrets/secretPatterns";
import { rememberBounded } from "./rememberBounded";

// A copy of a repo for the sandbox carries its files without git data; a worktree also leaves out installed packages. The folders of the
// agents' own tools (.planning is GSD's plan, .claude GSD's tools) are copied file by file, without any file that holds a secret, and never
// through a symbolic link.
const NEVER_COPIED_INSIDE = [".git", "node_modules"];
const CHECKED_FOLDERS = [".planning", ".claude"];

const VERDICT_CACHE_SIZE = 2000;

const verdicts = new Map<string, boolean>();

export interface RepoMembers {
  /** What goes into the tar, as `./`-prefixed paths from the root: its entries, and the checked folders file by file. */
  members: string[];
  /** Files of the checked folders (or a link in their place) left out: a secret by name or text, a link, or too big to scan. */
  leftOut: string[];
}

/** The members of a repo folder's copy: every root entry except `neverCopied`, the checked folders screened. */
export function repoMembers(root: string, neverCopied: string[]): RepoMembers {
  const members: string[] = [];
  const leftOut: string[] = [];

  for (const entry of readdirSync(root).filter((name) => !neverCopied.includes(name))) {
    if (CHECKED_FOLDERS.includes(entry)) {
      collectCheckedFolder(root, entry, members, leftOut);
    } else {
      members.push(`./${entry}`);
    }
  }

  return { members: members.filter(isListable), leftOut };
}

/** A worktree's copy: no .git and no installed packages. */
export function worktreeMembers(root: string): RepoMembers {
  return repoMembers(root, NEVER_COPIED_INSIDE);
}

// A name with a line break cannot be a line of tar's list.
function isListable(member: string): boolean {
  return !/[\r\n]/.test(member);
}

function collectCheckedFolder(root: string, folder: string, members: string[], leftOut: string[]): void {
  if (lstatSync(join(root, folder)).isSymbolicLink()) {
    leftOut.push(folder);

    return;
  }

  collectSafeFiles(root, folder, members, leftOut);
}

// Entries that are neither a plain file nor a folder (a link) are not followed and not copied.
function collectSafeFiles(root: string, relative: string, members: string[], leftOut: string[]): void {
  for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
    const path = `${relative}/${entry.name}`;

    if (entry.isDirectory()) {
      collectDirectory(root, path, entry.name, members, leftOut);
    } else if (entry.isFile()) {
      collectFile(root, path, members, leftOut);
    } else {
      leftOut.push(path);
    }
  }
}

function collectDirectory(root: string, path: string, name: string, members: string[], leftOut: string[]): void {
  if (!NEVER_COPIED_INSIDE.includes(name)) {
    collectSafeFiles(root, path, members, leftOut);
  }
}

function collectFile(root: string, path: string, members: string[], leftOut: string[]): void {
  if (isSafeFile(root, path)) {
    members.push(`./${path}`);
  } else {
    leftOut.push(path);
  }
}

function isSafeFile(root: string, path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);

  if (isSecretFileName(name)) {
    return false;
  }

  const full = join(root, path);
  const stat = lstatSync(full);

  if (stat.size > MAX_SCANNED_BYTES) {
    return false;
  }

  return !holdsSecret(full, stat);
}

function holdsSecret(full: string, stat: Stats): boolean {
  const key = `${full}:${stat.size}:${stat.mtimeMs}`;
  const known = verdicts.get(key);

  if (known !== undefined) {
    return known;
  }

  const verdict = containsSecret(readFileSync(full, "latin1"));

  rememberBounded(verdicts, key, verdict, VERDICT_CACHE_SIZE);

  return verdict;
}
