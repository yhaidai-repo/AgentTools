import { git } from "@agenttools/runtime";
import { containerPathOf, type HostFolder } from "@powerloom/core";
import { lstat, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { containerGitDir, containerPathIn, isInsideMount } from "./gitdirPath";
import type { PcCheckoutResult } from "./models/PcCheckoutResult";
import type { PcCheckoutsHost } from "./models/PcCheckoutsHost";

const NO_HOST = "the runner doesn't know the PC's repos folder (REPOS_HOST_ROOT is not set), so no checkout on the PC can be read";
const HEAD_BRANCH = /^ref:\s*refs\/heads\/(.+?)\s*$/;

/** A person's checkout the task names by its PC path, as this container reads it under the repos mount (read-only): its git dir followed through the `.git` file of
 *  a worktree (a PC path in it translated), the main checkout's git dir its branches are in, and the branch it is on. A path outside the repos folder, or leading out of
 *  it through a link, is not supported. Nothing is written. */
export async function locatePcCheckout(hostPath: string, host: PcCheckoutsHost | null): Promise<PcCheckoutResult> {
  if (!host) {
    return failed(NO_HOST);
  }

  const workTree = containerPathOf(hostPath, [host.folder]);

  if (workTree === null) {
    return failed(`${hostPath} is outside the PC's repos folder ${host.folder.hostRoot}; checkouts elsewhere on the PC are not supported`);
  }

  try {
    return await checkoutAt(hostPath, workTree, host);
  } catch (error) {
    return failed(`${hostPath} can't be read as a git checkout: ${firstLine(error)}`);
  }
}

async function checkoutAt(hostPath: string, workTree: string, host: PcCheckoutsHost): Promise<PcCheckoutResult> {
  const folder = await realInside(workTree, host.folder);
  const gitDir = folder === null ? null : await gitDirOf(folder, host.folder);
  const commonDir = gitDir === null ? null : await commonDirOf(gitDir, host.folder);

  if (folder === null || gitDir === null || commonDir === null) {
    return failed(`${hostPath} has no git dir inside the PC's repos folder ${host.folder.hostRoot} (a link or a .git file leads out of it, or it is no checkout)`);
  }

  const checkout = { hostPath, workTree: folder, commonDir, branch: await headBranch(gitDir), excludesFile: join(commonDir, "info", "exclude"), autocrlf: await autocrlfOf(commonDir, host.userGitConfig) };

  return { checkout, problem: null };
}

// A worktree's `.git` is a file naming its admin dir; a main checkout's is the folder itself.
async function gitDirOf(workTree: string, folder: HostFolder): Promise<string | null> {
  const dotGit = join(workTree, ".git");
  const entry = await lstat(dotGit);

  if (entry.isDirectory()) {
    return dotGit;
  }

  const named = entry.isFile() ? containerGitDir(await readFile(dotGit, "utf8"), workTree, folder) : null;

  return named === null ? null : realInside(named, folder);
}

// A worktree's admin dir names the main checkout's git dir in `commondir` (relative, as git writes it); a main checkout's git dir is its own.
async function commonDirOf(gitDir: string, folder: HostFolder): Promise<string | null> {
  const named = await readFile(join(gitDir, "commondir"), "utf8").catch(() => null);
  const commonDir = named === null ? gitDir : containerPathIn(named.trim(), gitDir, folder);

  return commonDir === null ? null : realInside(commonDir, folder);
}

async function headBranch(gitDir: string): Promise<string | null> {
  const head = await readFile(join(gitDir, "HEAD"), "utf8");

  return HEAD_BRANCH.exec(head)?.[1] ?? null;
}

// What the person's git does with line endings: the repo's setting, else their global one; a setting git can't read counts as none.
async function autocrlfOf(commonDir: string, userGitConfig: string | null): Promise<string | null> {
  const files = [join(commonDir, "config"), ...(userGitConfig ? [userGitConfig] : [])];
  const values = await Promise.all(files.map((file) => git(["config", "--file", file, "--get", "core.autocrlf"]).then((output) => output.trim(), () => "")));

  return values.find((value) => value.length > 0) ?? null;
}

async function realInside(path: string, folder: HostFolder): Promise<string | null> {
  const real = await realpath(path);

  return isInsideMount(real, folder.mount) ? real : null;
}

function failed(problem: string): PcCheckoutResult {
  return { checkout: null, problem };
}

function firstLine(error: unknown): string {
  return error instanceof Error ? error.message.split("\n")[0] : String(error);
}
