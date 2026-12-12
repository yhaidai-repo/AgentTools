import type { Dirent } from "node:fs";
import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import { join, posix, relative, sep } from "node:path";
import { ownerPrefix } from "@powerloom/sandbox";
import type { RecordingFile } from "../models/RecordingFile";
import type { RecordingRef } from "../models/RecordingRef";
import type { RecordingType } from "../models/RecordingType";
import type { RunRecording } from "../models/RunRecording";

// The browser service records a run's cases under this owner name, behind the stack's own prefix (the agents'
// RUN_OWNER_PREFIX; core doesn't depend on the agents package).
export const RUN_OWNER = "powerloom-run-";
const RUN_FOLDER = new RegExp(`${RUN_OWNER}([0-9]+)$`);
// Each part of a case or file path as browser_open and the MCP make them: no separators and no leading dot, so never "..".
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// A screenshot the agent saved in a folder of its case (shots/after.png) is a few levels deep at most.
const MAX_FILE_PARTS = 4;
// Linux refuses to open a link with it; Windows has no such flag, and the real-path check covers it there.
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
// What a file or folder that the daily cleanup or the browser service removed meanwhile answers with.
const GONE = new Set(["ENOENT", "ENOTDIR", "ELOOP"]);
const TYPES: Record<string, RecordingType> = {
  ".webm": { kind: "video", contentType: "video/webm" },
  ".png": { kind: "image", contentType: "image/png" },
  ".jpg": { kind: "image", contentType: "image/jpeg" },
  ".jpeg": { kind: "image", contentType: "image/jpeg" },
  ".webp": { kind: "image", contentType: "image/webp" },
  ".zip": { kind: "trace", contentType: "application/zip" },
};

// The browser-recordings volume, mounted read-only into the web and Flow apps (compose services `web` and `flow`).
export function recordingsRoot(): string {
  return process.env.BROWSER_RECORDINGS || "/recordings";
}

// A run's videos, screenshots and traces, case by case (KI-030), files in a case's folders as `shots/after.png`; the
// cases' page snapshots and console logs are left out.
export async function listRunRecordings(runId: number, root = recordingsRoot()): Promise<RunRecording[]> {
  const folder = runFolder(root, runId);

  if (!folder) {
    return [];
  }

  const cases = (await readEntries(folder, false)).filter((entry) => entry.isDirectory() && NAME.test(entry.name)).map((entry) => entry.name);
  const perCase = await Promise.all(cases.map((caseName) => caseRecordings(folder, caseName)));

  return perCase.flat();
}

// One recording of the run's own folder, opened: the caller streams from the handle and closes it. Anything else is not
// found: a part with a separator or a leading dot, a file that isn't a recording, a link, a file whose real path
// leaves the run's folder, or one removed meanwhile. The checks and the read share the one open handle.
export async function findRunRecording(runId: number, caseName: string, fileParts: string[], root = recordingsRoot()): Promise<RecordingFile | null> {
  const file = fileParts.join("/");
  const type = typeOf(file);
  const folder = runFolder(root, runId);

  if (!folder || !type || !isRecordingPath([caseName, ...fileParts])) {
    return null;
  }

  try {
    return await openInside(folder, join(folder, caseName, ...fileParts), { caseName, file, type });
  } catch (error) {
    return whenGone(error);
  }
}

// Which recording a path the browser service listed (`/recordings/<prefix>powerloom-run-<id>/<case>/<file>`) is, by the
// same rules the file route applies; anything else (no run folder, a dot or separator in a part, a file that isn't a
// recording) is null.
export function recordingRefOf(path: string): RecordingRef | null {
  const parts = path.split("/").filter((part) => part !== "");
  const runIndex = parts.findIndex((part) => RUN_FOLDER.test(part));
  const [caseName, ...fileParts] = parts.slice(runIndex + 1);
  const file = fileParts.join("/");
  const type = typeOf(file);

  if (runIndex < 0 || !type || !parts.every((part) => NAME.test(part)) || !isRecordingPath([caseName, ...fileParts])) {
    return null;
  }

  return { runId: Number(RUN_FOLDER.exec(parts[runIndex])![1]), caseName, file, kind: type.kind };
}

async function openInside(folder: string, path: string, names: { caseName: string; file: string; type: RecordingType }): Promise<RecordingFile | null> {
  const [realFolder, realPath] = await Promise.all([realpath(folder), realpath(path)]);

  if (!realPath.startsWith(`${realFolder}${sep}`)) {
    return null;
  }

  const handle = await open(realPath, constants.O_RDONLY | NO_FOLLOW);
  const info = await handle.stat();

  if (!info.isFile()) {
    await handle.close();

    return null;
  }

  return { handle, caseName: names.caseName, file: names.file, kind: names.type.kind, bytes: info.size, contentType: names.type.contentType };
}

function whenGone(error: unknown): null {
  if (!GONE.has((error as NodeJS.ErrnoException).code ?? "")) {
    throw error;
  }

  return null;
}

// An invalid POWERLOOM_OWNER_PREFIX is the stack's configuration error: the pages show no recordings instead of failing.
function runFolder(root: string, runId: number): string | null {
  try {
    return join(root, `${ownerPrefix()}${RUN_OWNER}${runId}`);
  } catch (error) {
    console.error(`Browser recordings are not shown: ${(error as Error).message}`);

    return null;
  }
}

async function caseRecordings(folder: string, caseName: string): Promise<RunRecording[]> {
  const caseFolder = join(folder, caseName);
  const files = (await readEntries(caseFolder, true)).filter((entry) => entry.isFile()).map((entry) => relative(caseFolder, join(entry.parentPath, entry.name)).split(sep));
  const recordings = files.filter((parts) => parts.length <= MAX_FILE_PARTS && parts.every((part) => NAME.test(part)) && typeOf(parts.at(-1)!) !== null);

  const listed = await Promise.all(recordings.map((parts) => recordingOf(caseFolder, caseName, parts)));

  return listed.filter((recording) => recording !== null);
}

// A file the cleanup removed between the folder read and its size is left out.
async function recordingOf(caseFolder: string, caseName: string, parts: string[]): Promise<RunRecording | null> {
  const file = parts.join("/");
  const info = await stat(join(caseFolder, ...parts)).catch(whenGone);

  return info ? { caseName, file, kind: typeOf(file)!.kind, bytes: info.size } : null;
}

// A Dirent of a link is neither a file nor a folder, and a recursive read doesn't enter a linked folder, so no link is listed.
async function readEntries(folder: string, recursive: boolean): Promise<Dirent[]> {
  const entries = await readdir(folder, { withFileTypes: true, recursive }).catch(() => [] as Dirent[]);

  return entries.sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name)));
}

function isRecordingPath(parts: string[]): boolean {
  return parts.length >= 2 && parts.length <= MAX_FILE_PARTS + 1 && parts.every((part) => NAME.test(part));
}

function typeOf(file: string): RecordingType | null {
  return TYPES[posix.extname(file).toLowerCase()] ?? null;
}
