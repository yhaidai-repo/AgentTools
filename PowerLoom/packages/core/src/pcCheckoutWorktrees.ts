import { access, readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { containerPathOf } from "./hostPaths";
import type { HostFolder } from "./models/HostFolder";
import type { PcCheckoutChoice } from "./models/PcCheckoutChoice";

const HEAD_BRANCH = /^ref:\s*refs\/heads\/(.+?)\s*$/;
const DOT_GIT_SUFFIX = /\/\.git$/;

// A repository's worktrees as `<repo>/.git/worktrees/<id>/gitdir` name them (the PC path of the worktree's `.git` file), read through the
// repos mount. One that git wrote outside the repos folder, or whose folder is gone, is left out: nothing reads it.
export async function worktreeChoicesOf(repo: string, folder: HostFolder): Promise<PcCheckoutChoice[]> {
  const admin = join(folder.mount, repo, ".git", "worktrees");
  const ids = await readdir(admin).catch(() => [] as string[]);
  const found = await Promise.all(ids.map((id) => worktreeOf(repo, join(admin, id), folder)));

  return found.filter((choice): choice is PcCheckoutChoice => choice !== null).sort((first, second) => first.label.localeCompare(second.label));
}

async function worktreeOf(repo: string, adminDir: string, folder: HostFolder): Promise<PcCheckoutChoice | null> {
  const named = await readFile(join(adminDir, "gitdir"), "utf8").catch(() => null);
  const path = named === null ? null : named.trim().replace(/\\/g, "/").replace(DOT_GIT_SUFFIX, "");
  const inMount = path === null ? null : containerPathOf(path, [folder]);

  if (path === null || inMount === null || !(await exists(inMount))) {
    return null;
  }

  return { label: `${repo} · ${(await branchOf(adminDir)) ?? basename(path)}`, path };
}

async function branchOf(adminDir: string): Promise<string | null> {
  const head = await readFile(join(adminDir, "HEAD"), "utf8").catch(() => "");

  return HEAD_BRANCH.exec(head)?.[1] ?? null;
}

function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}
