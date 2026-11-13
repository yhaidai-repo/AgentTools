import { constants } from "node:fs";
import { lstat, mkdir, open, readlink, realpath } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { WorktreePlace as Place } from "../models/WorktreePlace";
import { WorktreeFsError } from "./WorktreeFsError";

// The runner's own reads and writes inside a run's worktree. A run can leave a symbolic link anywhere in it (`.planning/STATE.md`
// pointing at a secret, `.planning/config.json` at a file the runner may write), and a plain `readFile` or `writeFile` follows it
// with the runner's rights. Each path is walked from the worktree's root one part at a time, a link or a part of the wrong kind
// refuses it, the last part is opened with O_NOFOLLOW where the system has it, and where Linux can say where the open file really
// is (/proc/self/fd) that place must be the one asked for: a folder swapped for a link between the walk and the open is caught.
// Call these while no process of the run is running where you can: the walk and the open are separate steps.
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;


/** The file's text, or null when it does not exist. A link, or a folder in the way, throws WorktreeFsError. */
export async function readWorktreeText(worktree: string, path: string): Promise<string | null> {
  const place = placeOf(worktree, path);

  if (!(await walk(place))) {
    return null;
  }

  return withFile(place, constants.O_RDONLY | NO_FOLLOW, async (file) => file.readFile("utf8"));
}

/** Writes the file, making the folders above it. Replaces an existing file in place; a link or a non-file in the way throws. */
export async function writeWorktreeText(worktree: string, path: string, content: string): Promise<void> {
  const place = placeOf(worktree, path);

  await makeFolders(place.root, place.parts.slice(0, -1));
  await refuseNonFile(place);

  // Truncated only once the open file is known to be the one asked for.
  await withFile(place, constants.O_WRONLY | constants.O_CREAT | NO_FOLLOW, async (file) => {
    await file.truncate(0);
    await file.writeFile(content, "utf8");
  });
}

/** Makes the folder and the ones above it, each checked on the way. */
export async function ensureWorktreeFolder(worktree: string, path: string): Promise<string> {
  const place = placeOf(worktree, path);

  await makeFolders(place.root, place.parts);

  return place.target;
}

/** Tells whether the part of the worktree at `path` is a real file or folder (not a link) of the kind asked for. */
export async function isPlainEntry(worktree: string, path: string, kind: "file" | "folder"): Promise<boolean> {
  const info = await lstatOrNull(placeOf(worktree, path).target);

  return info !== null && !info.isSymbolicLink() && (kind === "file" ? info.isFile() : info.isDirectory());
}

function placeOf(worktree: string, path: string): Place {
  const root = resolve(worktree);
  const target = resolve(root, path);
  const fromRoot = relative(root, target);

  if (fromRoot === "" || fromRoot.startsWith("..") || isAbsolute(fromRoot)) {
    throw new WorktreeFsError(`${path} is not inside the worktree.`);
  }

  return { root, target, parts: fromRoot.split(sep).filter(Boolean) };
}

// Each existing part of the path must be a real folder (the last one a real file); false when a part does not exist.
async function walk(place: Place): Promise<boolean> {
  const prefixes = place.parts.map((_, index) => join(place.root, ...place.parts.slice(0, index + 1)));
  const infos = await Promise.all(prefixes.map(lstatOrNull));
  const firstMissing = infos.indexOf(null);
  const present = firstMissing === -1 ? infos : infos.slice(0, firstMissing);

  present.forEach((info, index) => refuseWrongKind(place.parts[index], info!, index === place.parts.length - 1 ? "file" : "folder"));

  return firstMissing === -1;
}

async function makeFolders(root: string, parts: string[]): Promise<void> {
  for (const [index, name] of parts.entries()) {
    await makeFolder(join(root, ...parts.slice(0, index + 1)), name);
  }
}

// A folder that is there must be a real one (not a link); else it is made.
async function makeFolder(folder: string, name: string): Promise<void> {
  const info = await lstatOrNull(folder);

  if (info === null) {
    await mkdir(folder);

    return;
  }

  refuseWrongKind(name, info, "folder");
}

async function refuseNonFile(place: Place): Promise<void> {
  const info = await lstatOrNull(place.target);

  if (info !== null) {
    refuseWrongKind(place.parts.at(-1) ?? place.target, info, "file");
  }
}

function refuseWrongKind(name: string, info: { isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean }, kind: "file" | "folder"): void {
  if (info.isSymbolicLink()) {
    throw new WorktreeFsError(`${name} is a symbolic link: the runner does not follow links in a worktree.`);
  }

  if (kind === "file" ? !info.isFile() : !info.isDirectory()) {
    throw new WorktreeFsError(`${name} is not a plain ${kind}: the runner does not use it.`);
  }
}

async function withFile<T>(place: Place, flags: number, use: (file: FileHandle) => Promise<T>): Promise<T> {
  const file = await open(place.target, flags, 0o644).catch(refuseLinkOpen);

  try {
    await refuseNonRegular(file, place);
    await refuseMovedPlace(file, place);

    return await use(file);
  } finally {
    await file.close();
  }
}

// O_NOFOLLOW makes the open of a link fail with ELOOP (EMLINK on some systems): a link put there after the walk.
function refuseLinkOpen(error: NodeJS.ErrnoException): never {
  if (error.code === "ELOOP" || error.code === "EMLINK") {
    throw new WorktreeFsError(`${error.path ?? "a file"} is a symbolic link: the runner does not follow links in a worktree.`);
  }

  throw error;
}

async function refuseNonRegular(file: FileHandle, place: Place): Promise<void> {
  if (!(await file.stat()).isFile()) {
    throw new WorktreeFsError(`${place.target} is not a plain file: the runner does not use it.`);
  }
}

// Where the open file really is, as the system says it: the worktree's real folder plus the parts asked for.
async function refuseMovedPlace(file: FileHandle, place: Place): Promise<void> {
  if (process.platform !== "linux") {
    return;
  }

  const expected = join(await realpath(place.root), ...place.parts);
  const actual = await readlink(`/proc/self/fd/${file.fd}`).catch(() => expected);

  if (actual !== expected) {
    throw new WorktreeFsError(`${place.target} is not where the runner opened it (${actual}): a link was put in its path.`);
  }
}

async function lstatOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code === "ENOENT" || code === "ENOTDIR") {
      return null;
    }

    throw error;
  }
}
