import { lstat } from "node:fs/promises";
import { join } from "node:path";
import type { OversizedEdits } from "../models/OversizedEdits";

type Git = (args: string[]) => Promise<string>;

/** The work tree's files over `maxBytes` that a snapshot would otherwise hash and store (untracked and unignored ones, and tracked ones), read from their sizes on disk
 *  before anything is added, so a build output or a dump never lands in the clone. `skip` is every one of them; `leftOut` the ones that are edits: new files, and tracked
 *  ones whose size is not the base's (a same-size edit of a big file is not told apart, and keeps its committed version too). Run with the snapshot's temp index. */
export async function oversizedEdits(git: Git, workTree: string, base: string, maxBytes: number): Promise<OversizedEdits> {
  const untracked = await namesOf(git, ["ls-files", "--others", "--exclude-standard", "-z"]);
  const tracked = await namesOf(git, ["ls-files", "--modified", "-z"]);
  const bigNew = await overLimit(workTree, untracked, maxBytes);
  const bigTracked = await overLimit(workTree, tracked, maxBytes);
  const resized = await Promise.all(bigTracked.map((file) => hasOtherSize(git, base, file)));

  return { skip: [...bigNew, ...bigTracked].map((file) => file.path), leftOut: [...bigNew, ...bigTracked.filter((_, index) => resized[index])].map((file) => file.path) };
}

async function namesOf(git: Git, args: string[]): Promise<string[]> {
  return [...new Set((await git(args)).split("\0").filter(Boolean))];
}

// Only plain files count: a deleted file has no size, a folder (an untracked repo) is skipped by stageAll already, a link is small.
async function overLimit(workTree: string, paths: string[], maxBytes: number): Promise<{ path: string; size: number }[]> {
  const sizes = await Promise.all(paths.map((path) => lstat(join(workTree, path)).then((entry) => (entry.isFile() ? entry.size : 0), () => 0)));

  return paths.map((path, index) => ({ path, size: sizes[index] })).filter((file) => file.size > maxBytes);
}

// A base blob that isn't in the clone (or a path the base lacks) has no size to compare: it counts as an edit.
async function hasOtherSize(git: Git, base: string, file: { path: string; size: number }): Promise<boolean> {
  const baseSize = await git(["cat-file", "-s", `${base}:${file.path}`]).then((output) => Number(output.trim()), () => null);

  return baseSize !== file.size;
}
