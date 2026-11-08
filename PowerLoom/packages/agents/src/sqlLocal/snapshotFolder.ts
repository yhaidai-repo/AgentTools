import { createHash } from "node:crypto";
import type { DocsVault } from "../models/DocsVault";
import type { FolderResolution } from "./models/FolderResolution";
import type { SnapshotFileInfo } from "./models/SnapshotFileInfo";
import type { SnapshotRead } from "./models/SnapshotRead";
import type { TarEntry } from "./models/TarEntry";

// Where the snapshot export writes inside a vault: one folder per manifest name, one subfolder per export, and
// `latest.json` beside them pointing at the newest.
export const SNAPSHOT_ROOT = ".sql-snapshots";

const INFO_FILE = "snapshot.json";
const MANIFEST_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SNAPSHOT_FILE = /^(01-schema-pre\.sql|03-schema-post\.sql|02-data\/[^/\\]+\.sql)$/;
// A snapshot is read whole into memory and sent in one request.
const MAX_SNAPSHOT_BYTES = 256 * 1024 * 1024;

// The folder an input names: a folder under `.sql-snapshots`, or a manifest name, which means its newest export.
export async function resolveSnapshotFolder(vault: DocsVault, snapshot: string): Promise<FolderResolution> {
  const input = snapshot.trim().replace(/\/+$/, "");

  if (input.includes("/")) {
    return folderUnderRoot(input);
  }

  return MANIFEST_NAME.test(input) ? latestFolderOf(vault, input) : { ok: false, message: `${snapshot} is neither a folder under ${SNAPSHOT_ROOT} nor a manifest name.` };
}

function folderUnderRoot(folder: string): FolderResolution {
  const segments = folder.split("/");
  const isUnderRoot = segments[0] === SNAPSHOT_ROOT && segments.length >= 3 && segments.slice(1).every((segment) => MANIFEST_NAME.test(segment));

  return isUnderRoot ? { ok: true, folder } : { ok: false, message: `A snapshot folder lives under ${SNAPSHOT_ROOT}/<name>/<export>; ${folder} does not.` };
}

async function latestFolderOf(vault: DocsVault, name: string): Promise<FolderResolution> {
  const pointer = await vault.readNote(`${SNAPSHOT_ROOT}/${name}/latest.json`);
  const folder = pointerFolder(pointer);

  if (!folder) {
    return { ok: false, message: `No export of ${name} was found: ${SNAPSHOT_ROOT}/${name}/latest.json is missing or unreadable. Export it first, or name the folder.` };
  }

  return folderUnderRoot(folder);
}

function pointerFolder(text: string | null): string | null {
  try {
    const parsed = text === null ? null : (JSON.parse(text) as { folder?: unknown });

    return typeof parsed?.folder === "string" ? parsed.folder : null;
  } catch {
    return null;
  }
}

// The files `snapshot.json` lists plus itself, each checked against its checksum.
export async function readSnapshotFolder(vault: DocsVault, folder: string): Promise<SnapshotRead> {
  const info = await vault.readNote(`${folder}/${INFO_FILE}`);
  const files = info === null ? null : listedFiles(info);

  if (!files) {
    return { ok: false, message: `${folder}/${INFO_FILE} is missing or has no file list: that is not a snapshot folder.` };
  }

  const problem = listProblem(files);

  if (problem) {
    return { ok: false, message: `${folder}/${INFO_FILE}: ${problem}` };
  }

  return readListed(vault, folder, files, info!);
}

function listedFiles(info: string): SnapshotFileInfo[] | null {
  try {
    const files = (JSON.parse(info) as { files?: unknown }).files;

    return Array.isArray(files) ? (files as SnapshotFileInfo[]) : null;
  } catch {
    return null;
  }
}

function listProblem(files: SnapshotFileInfo[]): string | null {
  const unexpected = files.find((file) => typeof file?.path !== "string" || !SNAPSHOT_FILE.test(file.path));

  if (unexpected) {
    return `the file ${JSON.stringify(unexpected.path)} is not one a snapshot has.`;
  }

  return files.some((file) => file.path === "01-schema-pre.sql") ? null : "the schema script 01-schema-pre.sql is not listed.";
}

async function readListed(vault: DocsVault, folder: string, files: SnapshotFileInfo[], info: string): Promise<SnapshotRead> {
  const entries: TarEntry[] = [{ path: INFO_FILE, content: info }];
  let bytes = Buffer.byteLength(info);

  for (const file of files) {
    const content = await vault.readNote(`${folder}/${file.path}`);
    const problem = fileProblem(folder, file, content, bytes);

    if (problem) {
      return { ok: false, message: problem };
    }

    entries.push({ path: file.path, content: content! });
    bytes += Buffer.byteLength(content!);
  }

  return { ok: true, folder, entries };
}

function fileProblem(folder: string, file: SnapshotFileInfo, content: string | null, bytesSoFar: number): string | null {
  if (content === null) {
    return `${folder}/${file.path} is listed in ${INFO_FILE} but missing from the vault.`;
  }

  if (createHash("sha256").update(content).digest("hex") !== file.sha256) {
    return `${folder}/${file.path} does not match the checksum in ${INFO_FILE}: the export was changed or is incomplete.`;
  }

  return bytesSoFar + Buffer.byteLength(content) > MAX_SNAPSHOT_BYTES ? `The snapshot ${folder} is larger than ${MAX_SNAPSHOT_BYTES / 1024 / 1024} MB.` : null;
}
