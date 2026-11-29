import { ensureWorktreeFolder, readWorktreeText, writeWorktreeText, type GsdSeedFile } from "@agenttools/runtime";
import { isAbsolute, join, normalize } from "node:path/posix";

// The runner's writes into the run's worktree go through the no-follow file functions of the runtime: a link a run left in
// .planning/ (config.json pointing at a file the runner may write) is refused, never followed.
export const PLANNING_FOLDER = ".planning";

export async function createPlanningFolder(worktree: string): Promise<void> {
  await ensureWorktreeFolder(worktree, PLANNING_FOLDER);
}

/** Keeps every key already in config.json except `removed` and merges the seed's over it, one level deep (a seeded `workflow`
 *  switch keeps the other `workflow` keys); `commit_docs` is always false. Unchanged settings leave the file as it was. */
export async function writePlanningConfig(worktree: string, seed: Record<string, unknown>, removed: string[] = []): Promise<void> {
  const file = join(PLANNING_FOLDER, "config.json");
  const text = (await readWorktreeText(worktree, file)) ?? "";
  const config = parseJsonObject(file, text);
  const merged = { ...withoutKeys(mergeOneLevel(config, seed), removed), commit_docs: false };
  const isUnchanged = text.trim() !== "" && JSON.stringify(merged) === JSON.stringify(config);

  if (isUnchanged) {
    return;
  }

  await writeWorktreeText(worktree, file, `${JSON.stringify(merged, null, 2)}\n`);
}

/** Writes each seed file inside `folder`; a path that leaves the folder is refused before anything is written. */
export async function writeSeedFiles(worktree: string, files: GsdSeedFile[], folder: string = PLANNING_FOLDER): Promise<void> {
  const targets = files.map((file) => ({ path: insideFolder(folder, file.path), content: file.content }));

  for (const target of targets) {
    await writeWorktreeText(worktree, target.path, target.content);
  }
}

/** A folder-local .gitignore of `*` hides the folder and itself without touching the repo's own ignore files. */
export async function ignoreFolderContents(worktree: string, folder: string): Promise<void> {
  await ensureWorktreeFolder(worktree, folder);
  await writeWorktreeText(worktree, join(folder, ".gitignore"), "*\n");
}

function withoutKeys(config: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !keys.includes(key)));
}

function parseJsonObject(file: string, text: string): Record<string, unknown> {
  if (text.trim() === "") {
    return {};
  }

  const parsed: unknown = JSON.parse(text);

  if (!isPlainObject(parsed)) {
    throw new Error(`${file} is not a JSON object.`);
  }

  return parsed;
}

function mergeOneLevel(config: Record<string, unknown>, seed: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...config };

  for (const [key, value] of Object.entries(seed)) {
    const current = config[key];

    merged[key] = isPlainObject(current) && isPlainObject(value) ? { ...current, ...value } : value;
  }

  return merged;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The seed file's path below the worktree's root, as a path that stays inside the folder.
function insideFolder(folder: string, path: string): string {
  const forward = path.replace(/\\/g, "/");
  const target = normalize(join(folder, forward));

  if (isAbsolute(forward) || forward.split("/").includes("..") || !target.startsWith(`${folder}/`)) {
    throw new Error(`The GSD seed file "${path}" is not inside ${folder}/.`);
  }

  return target;
}
