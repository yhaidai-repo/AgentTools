import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import type { PinnedSource } from "./models/PinnedSource";
import type { RepoSnapshot } from "./models/RepoSnapshot";
import type { RunWorktree } from "./models/RunWorktree";
import type { SubmoduleSurvey } from "./models/SubmoduleSurvey";
import type { WrittenFile } from "./models/WrittenFile";
import { submoduleArchive, surveySubmodules } from "./submoduleArchives";
import { repoMembers } from "./worktreeMembers";

// An archive with no members: its two zero end blocks (tar refuses to write one).
const EMPTY_TAR_BYTES = 1024;
const NO_SUBMODULES: SubmoduleSurvey = { copies: [], empty: [] };
// A worktree also holds installed packages, which no sandbox copy carries.
const WORKTREE_EXCLUDED = [".git", "node_modules"];

// The files of the repo a sandbox copy comes from: the run's worktree for its repo, else the cached checkout. The initialised
// submodules of the cached clone are copied into their folders (a worktree has none of them, a cached checkout often neither). The
// archives are written one after the other, so the sandbox reads them with tar's ignore-zeros.
// A run without a worktree for the repo whose source is a pinned commit (a branch only the runner has) gets that commit's files, from a detached checkout removed once the archive is read, not the default branch's.
export async function snapshotOf(cacheRoot: string, worktree: RunWorktree | null, name: string, pinned: PinnedSource | null = null): Promise<RepoSnapshot> {
  if (!isWorktreeRepo(worktree, name) && pinned?.repo.name === name) {
    return pinnedSnapshot(cacheRoot, pinned);
  }

  const submodules = await surveyOrNone(join(cacheRoot, name));
  const files = isWorktreeRepo(worktree, name) ? repoSnapshot(worktree!.path, WORKTREE_EXCLUDED) : repoSnapshot(join(cacheRoot, name), [".git"], submoduleFoldersOf(submodules));

  return { tar: followedBySubmodules(files, submodules, ""), submodules };
}

// The pinned commit checked out detached in a folder of its own and copied as a workspace of one repo (its submodules come from the cache's clone); the folder goes when the archive has been read or abandoned.
async function pinnedSnapshot(cacheRoot: string, pinned: PinnedSource): Promise<RepoSnapshot> {
  const parent = mkdtempSync(join(tmpdir(), "pinned-source-"));
  const path = join(parent, pinned.repo.name);
  const remove = once(() => removePinned(pinned, path, parent));

  try {
    await pinned.checkout.checkoutCommit(pinned.repo, pinned.commit, path);

    const submodules = await surveyOrNone(join(cacheRoot, pinned.repo.name));
    const tar = await workspaceSnapshot(cacheRoot, [pinned.repo.name], { [pinned.repo.name]: parent });

    return { tar: removedAfter(tar, remove), submodules };
  } catch (error) {
    await remove();
    throw error;
  }
}

async function removePinned(pinned: PinnedSource, path: string, parent: string): Promise<void> {
  await pinned.checkout.removeCheckout(pinned.repo, path).catch(() => undefined);
  rmSync(parent, { recursive: true, force: true });
}

// The removal runs once, whichever comes first: the archive read to its end, a read that fails, or the reader giving it up.
function once(action: () => Promise<void>): () => Promise<void> {
  let done: Promise<void> | null = null;

  return () => (done ??= action());
}

// A stream of its own, so the removal also runs when nobody reads it: `cancel` is called when the reader gives up (a generator that never started would never run its `finally`).
function removedAfter(files: ReadableStream<Uint8Array>, remove: () => Promise<void>): ReadableStream<Uint8Array> {
  const reader = files.getReader();

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();

        if (done) {
          controller.close();
          await remove();

          return;
        }

        controller.enqueue(value);
      } catch (error) {
        await remove();
        controller.error(error);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
      await remove();
    },
  });
}

export function isWorktreeRepo(worktree: RunWorktree | null, name: string): boolean {
  return worktree?.repo === name;
}

// A folder's files as a tar stream, without .git: the copy in the sandbox carries no remote, no history and no
// sign-in. The cache never refreshes a repo while a run holds it, so a cached checkout's files are the run's commit.
// `excluded` names entries at the root only; they are left out of the member list rather than passed as --exclude,
// whose patterns GNU tar anchors at the root while bsdtar and BusyBox match them at any depth.
// `excludedPaths` are exact paths below the root, left out wherever tar meets them (the `.git` pointer files of initialised submodules).
// The .planning and .claude folders go file by file, without the files that hold a secret and never through a link.
export function repoSnapshot(path: string, excluded: string[] = [".git"], excludedPaths: string[] = []): ReadableStream<Uint8Array> {
  return tarOf(path, screenedMembers(path, excluded), excludedPaths);
}

function screenedMembers(path: string, excluded: string[], prefix = ""): string[] {
  const { members, leftOut } = repoMembers(path, excluded);

  if (leftOut.length > 0) {
    console.warn(`copy of ${path}: left out ${leftOut.length} file(s) that hold a secret, are links or cannot be checked: ${leftOut.slice(0, 5).join(", ")}`);
  }

  return members.map((member) => `./${prefix}${member.slice(2)}`);
}

// The files of several repos of the cache side by side, as a tar with a folder per repo (each without .git, like repoSnapshot): the layout a restore needs when a
// repo's solutions reference its sibling repos next to it. Members are named one by one (`<repo>/<entry>`), never passed as --exclude patterns.
// `parentOf` names, for a repo whose files are not the cache's (a review's merge-base checkout), the folder that holds its folder `<name>`; its submodules still come from the cache's clone.
export async function workspaceSnapshot(cacheRoot: string, names: string[], parentOf: Record<string, string> = {}): Promise<ReadableStream<Uint8Array>> {
  const surveys = await Promise.all(names.map((name) => surveyOrNone(join(cacheRoot, name))));
  const parents = [...new Set(names.map((name) => parentOf[name] ?? cacheRoot))];
  const tars = parents.map((parent) => () => workspaceTar(parent, names.filter((name) => (parentOf[name] ?? cacheRoot) === parent), names, surveys));
  const archives = surveys.flatMap((survey, index) => survey.copies.map((copy) => () => submoduleArchive(copy, `${names[index]}/`)));

  return archivesFollowing(tars[0](), [...tars.slice(1), ...archives]);
}

function workspaceTar(parent: string, own: string[], names: string[], surveys: SubmoduleSurvey[]): ReadableStream<Uint8Array> {
  const members = own.flatMap((name) => screenedMembers(join(parent, name), [".git"], `${name}/`));
  const excluded = own.flatMap((name) => submoduleFoldersOf(surveys[names.indexOf(name)]).map((path) => `${name}/${path}`));

  return tarOf(parent, members, excluded);
}

/** A repo of the cache as a restore sees it: its files with its initialised submodules', so a project reference into a submodule resolves. */
export async function restoreSnapshotOf(cacheRoot: string, repo: string): Promise<ReadableStream<Uint8Array>> {
  const survey = await surveyOrNone(join(cacheRoot, repo));

  return followedBySubmodules(repoSnapshot(join(cacheRoot, repo), [".git"], submoduleFoldersOf(survey)), survey, "");
}

/** The archive followed by one of files written for it; the sandbox extracts the two in turn. */
export function followedByFiles(archive: ReadableStream<Uint8Array>, files: WrittenFile[]): ReadableStream<Uint8Array> {
  return files.length === 0 ? archive : archivesFollowing(archive, [() => tarOfWritten(files)]);
}

// Written to a folder of their own, removed when their archive has been read or abandoned.
function tarOfWritten(files: WrittenFile[]): ReadableStream<Uint8Array> {
  const folder = mkdtempSync(join(tmpdir(), "written-files-"));

  for (const file of files) {
    mkdirSync(dirname(join(folder, file.path)), { recursive: true });
    writeFileSync(join(folder, file.path), file.text);
  }

  return removedAfter(tarOf(folder, files.map((file) => `./${file.path}`)), async () => rmSync(folder, { recursive: true, force: true }));
}

// A tar of the members (`./`-prefixed paths under `root`), listed in a file so a long list fits any command line.
function tarOf(root: string, members: string[], excludedPaths: string[] = []): ReadableStream<Uint8Array> {
  if (members.length === 0) {
    return Readable.toWeb(Readable.from([Buffer.alloc(EMPTY_TAR_BYTES)])) as ReadableStream<Uint8Array>;
  }

  const listFolder = mkdtempSync(join(tmpdir(), "snapshot-"));
  const list = join(listFolder, "members.txt");

  writeFileSync(list, `${members.map(listedName).join("\n")}\n`);

  const tar = spawn("tar", ["-c", ...excludedPaths.map((path) => `--exclude=${path}`), "-C", root, "-T", list], { stdio: ["ignore", "pipe", "pipe"] });

  tar.stderr.on("data", (chunk: Buffer) => console.error(`tar of ${root}: ${chunk.toString("utf8").trim()}`));
  tar.on("close", () => rmSync(listFolder, { recursive: true, force: true }));

  return Readable.toWeb(tar.stdout) as ReadableStream<Uint8Array>;
}

// The folder of each initialised submodule: its files come from the screened archive, never from the clone's working folder (which has its `.git` pointer and files no screening has seen).
function submoduleFoldersOf(survey: SubmoduleSurvey): string[] {
  return survey.copies.map((copy) => copy.path);
}

// The member as the archive names it: the path itself, as before; a name that starts with `-` keeps its `./` so tar does not read it as an option.
function listedName(member: string): string {
  const name = member.replace(/^\.\//, "");

  return name.startsWith("-") ? `./${name}` : name;
}

function followedBySubmodules(files: ReadableStream<Uint8Array>, survey: SubmoduleSurvey, prefix: string): ReadableStream<Uint8Array> {
  return archivesFollowing(files, survey.copies.map((copy) => () => submoduleArchive(copy, prefix)));
}

function archivesFollowing(files: ReadableStream<Uint8Array>, archives: Array<() => ReadableStream<Uint8Array>>): ReadableStream<Uint8Array> {
  if (archives.length === 0) {
    return files;
  }

  return Readable.toWeb(Readable.from(archivesInTurn(files, archives))) as ReadableStream<Uint8Array>;
}

// Each archive is started when the one before it has ended.
async function* archivesInTurn(files: ReadableStream<Uint8Array>, archives: Array<() => ReadableStream<Uint8Array>>): AsyncGenerator<Uint8Array> {
  yield* files;

  for (const archive of archives) {
    yield* archive();
  }
}

// A cached clone with no readable submodule data copies no submodules: the repo's own files still go.
async function surveyOrNone(cloneDir: string): Promise<SubmoduleSurvey> {
  try {
    return await surveySubmodules(cloneDir);
  } catch (error) {
    console.warn(`submodules of ${cloneDir} not read: ${error instanceof Error ? error.message : String(error)}`);

    return NO_SUBMODULES;
  }
}
