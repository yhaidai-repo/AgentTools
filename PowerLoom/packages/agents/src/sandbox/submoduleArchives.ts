import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { git, gitShellConfig } from "@agenttools/runtime";
import type { SubmoduleCopy } from "./models/SubmoduleCopy";
import type { SubmoduleSurvey } from "./models/SubmoduleSurvey";
import { rememberBounded } from "./rememberBounded";
import { filesToLeaveOut, screenedTree } from "./submoduleScreen";

const run = promisify(execFile);
const GITLINK_MODE = "160000";
const SUBMODULE_PATH_LINE = /^submodule\.(.+)\.path (.+)$/;
const GIT_FILE_POINTER = /^gitdir:\s*(.+?)\s*$/m;
const SCREENING_CACHE_SIZE = 32;

type Screening = Pick<SubmoduleCopy, "leftOut" | "tree">;

const screenings = new Map<string, Screening>();

// The submodules of a cached clone that are initialised there, with the commit its checkout pins: their contents go into a
// sandbox copy, read from the clone's own submodule git dir. Nothing is fetched (a missing object is a submodule left empty,
// and named as such), and no `.git` of a submodule is ever copied: `git archive` writes tracked files only.
export async function surveySubmodules(cloneDir: string): Promise<SubmoduleSurvey> {
  const copies: SubmoduleCopy[] = [];
  const empty: string[] = [];

  for (const path of await declaredSubmodulePaths(cloneDir)) {
    const copy = await copyOf(cloneDir, path);

    if (copy) {
      copies.push(copy);
    } else {
      empty.push(path);
    }
  }

  return { copies, empty };
}

/** The submodule's tracked files at its pinned commit as a tar whose members start with `prefix` and its path in the repo. */
export function submoduleArchive(copy: SubmoduleCopy, prefix = ""): ReadableStream<Uint8Array> {
  const archive = spawn("git", ["--git-dir", copy.gitDir, "archive", "--format=tar", `--prefix=${prefix}${copy.path}/`, copy.tree], { stdio: ["ignore", "pipe", "pipe"], env: plainGitEnv() });

  archive.stderr.on("data", (chunk: Buffer) => console.error(`git archive of ${copy.path}: ${chunk.toString("utf8").trim()}`));

  return Readable.toWeb(archive.stdout) as ReadableStream<Uint8Array>;
}

async function declaredSubmodulePaths(cloneDir: string): Promise<string[]> {
  if (!existsSync(join(cloneDir, ".gitmodules"))) {
    return [];
  }

  const lines = (await git(["config", "--file", ".gitmodules", "--get-regexp", String.raw`^submodule\..*\.path$`], cloneDir)).split(/\r?\n/);
  const paths = lines.map((line) => SUBMODULE_PATH_LINE.exec(line)?.[2]).filter((path): path is string => path !== undefined);

  return paths.filter(isPlainRelativePath);
}

// Paths come from a file in a clone; they name a folder inside it, never a place outside, and are safe as a tar prefix.
function isPlainRelativePath(path: string): boolean {
  return !isAbsolute(path) && !/[\\*?[]/.test(path) && !path.split("/").some((part) => part === ".." || part === "." || part === "");
}

async function copyOf(cloneDir: string, path: string): Promise<SubmoduleCopy | null> {
  const gitDir = submoduleGitDir(join(cloneDir, path));
  const commit = gitDir ? await pinnedCommit(cloneDir, path) : null;

  if (!gitDir || !commit || !(await hasCommit(gitDir, commit))) {
    return null;
  }

  return { path, commit, gitDir, ...(await screeningOf(gitDir, commit)) };
}

async function screeningOf(gitDir: string, commit: string): Promise<Screening> {
  const key = `${gitDir}@${commit}`;
  const cached = screenings.get(key);

  if (cached && (await hasObject(gitDir, cached.tree))) {
    remember(key, cached);

    return cached;
  }

  const leftOut = await filesToLeaveOut(gitDir, commit);
  const screening = { leftOut, tree: await screenedTree(gitDir, commit, leftOut) };

  remember(key, screening);

  return screening;
}

function remember(key: string, screening: Screening): void {
  rememberBounded(screenings, key, screening, SCREENING_CACHE_SIZE);
}

// The git dir of an initialised submodule: its `.git` is a file naming the clone's `.git/modules/<name>`, or a folder of its own.
function submoduleGitDir(folder: string): string | null {
  const dotGit = join(folder, ".git");

  if (!existsSync(dotGit)) {
    return null;
  }

  if (statSync(dotGit).isDirectory()) {
    return dotGit;
  }

  const pointer = GIT_FILE_POINTER.exec(readFileSync(dotGit, "utf8"))?.[1];

  return pointer ? resolve(folder, pointer) : null;
}

async function pinnedCommit(cloneDir: string, path: string): Promise<string | null> {
  const entry = (await git(["ls-files", "--stage", "--", path], cloneDir)).split(/\r?\n/).find((line) => line.startsWith(`${GITLINK_MODE} `));

  return entry?.split(/\s+/)[1] ?? null;
}

function hasCommit(gitDir: string, commit: string): Promise<boolean> {
  return hasObject(gitDir, `${commit}^{commit}`);
}

async function hasObject(gitDir: string, object: string): Promise<boolean> {
  try {
    await run("git", ["--git-dir", gitDir, "cat-file", "-e", object], { env: plainGitEnv() });

    return true;
  } catch {
    return false;
  }
}

function plainGitEnv(): NodeJS.ProcessEnv {
  return { ...process.env, ...gitShellConfig(), GIT_TERMINAL_PROMPT: "0" };
}
