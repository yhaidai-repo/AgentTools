import type { RecordingRef } from "../models/RecordingRef";
import type { RecordingType } from "../models/RecordingType";

// The browser service records a run's cases under this owner name, behind the stack's own prefix (the agents'
// RUN_OWNER_PREFIX; core doesn't depend on the agents package).
export const RUN_OWNER = "powerloom-run-";
export const RUN_FOLDER = new RegExp(`${RUN_OWNER}([0-9]+)$`);
// Each part of a case or file path as browser_open and the MCP make them: no separators and no leading dot, so never "..".
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// A screenshot the agent saved in a folder of its case (shots/after.png) is a few levels deep at most.
export const MAX_FILE_PARTS = 4;
const TYPES: Record<string, RecordingType> = {
  ".webm": { kind: "video", contentType: "video/webm" },
  ".png": { kind: "image", contentType: "image/png" },
  ".jpg": { kind: "image", contentType: "image/jpeg" },
  ".jpeg": { kind: "image", contentType: "image/jpeg" },
  ".webp": { kind: "image", contentType: "image/webp" },
  ".zip": { kind: "trace", contentType: "application/zip" },
};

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

export function isRecordingPath(parts: string[]): boolean {
  return parts.length >= 2 && parts.length <= MAX_FILE_PARTS + 1 && parts.every((part) => NAME.test(part));
}

export function typeOf(file: string): RecordingType | null {
  return TYPES[extensionOf(file)] ?? null;
}

function extensionOf(file: string): string {
  const name = file.slice(file.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");

  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}
