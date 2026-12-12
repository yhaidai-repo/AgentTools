import { posix } from "node:path";
import { Readable } from "node:stream";
import { findRunRecording, isRunInVault, type RecordingFile, type RequestedRange } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

// One file of a run's browser recordings (KI-030): the video plays, a screenshot shows, the trace downloads. Only the
// run's own folder of the recordings volume, by case and file path (`shots/after.png`); a run of another vault is not
// found, as on its page. Shared by every app's recording route.
export async function runRecordingResponse(db: PowerLoomDb, vault: string | null, runId: number, caseName: string, fileParts: string[], rangeHeader: string | null): Promise<Response> {
  const isFound = vault !== null && Number.isInteger(runId) && (await isRunInVault(db, runId, vault));
  const recording = isFound ? await findRunRecording(runId, caseName, fileParts) : null;

  return recording ? recordingResponse(recording, rangeHeader) : new Response("Not found", { status: 404 });
}

// A recording as the browser needs it: a video seeks with Range requests (206), a trace downloads, the rest shows inline.
// The body streams from the recording's open handle and closes it at the end; an answer without a body closes it now.
export async function recordingResponse(recording: RecordingFile, rangeHeader: string | null): Promise<Response> {
  const range = requestedRange(rangeHeader, recording.bytes);

  if (range.kind === "unsatisfiable" || recording.bytes === 0) {
    await recording.handle.close();
  }

  if (range.kind === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${recording.bytes}` } });
  }

  if (range.kind === "whole") {
    return new Response(bodyOf(recording, 0, recording.bytes - 1), { status: 200, headers: headersOf(recording, recording.bytes) });
  }

  const headers = { ...headersOf(recording, range.end - range.start + 1), "Content-Range": `bytes ${range.start}-${range.end}/${recording.bytes}` };

  return new Response(bodyOf(recording, range.start, range.end), { status: 206, headers });
}

// One range (`bytes=0-99`, `bytes=100-`, `bytes=-500`). Several ranges or a malformed header get the whole file, as
// RFC 9110 allows; a range that starts past the end is unsatisfiable.
export function requestedRange(header: string | null, size: number): RequestedRange {
  const match = header ? SINGLE_RANGE.exec(header.trim()) : null;

  if (!match || (match[1] === "" && match[2] === "")) {
    return { kind: "whole" };
  }

  return match[1] === "" ? suffixRange(Number(match[2]), size) : startRange(Number(match[1]), match[2], size);
}

function suffixRange(length: number, size: number): RequestedRange {
  if (length === 0 || size === 0) {
    return { kind: "unsatisfiable" };
  }

  return { kind: "part", start: Math.max(size - length, 0), end: size - 1 };
}

function startRange(start: number, endText: string, size: number): RequestedRange {
  const end = endText === "" ? size - 1 : Math.min(Number(endText), size - 1);

  if (start >= size || end < start) {
    return { kind: "unsatisfiable" };
  }

  return { kind: "part", start, end };
}

function headersOf(recording: RecordingFile, length: number): Record<string, string> {
  const disposition = recording.kind === "trace" ? `attachment; filename="${recording.caseName}-${posix.basename(recording.file)}"` : "inline";

  return {
    "Content-Type": recording.contentType,
    "Content-Length": String(length),
    "Content-Disposition": disposition,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

// An empty file has no byte to stream (its handle is already closed): a read stream with end -1 would read it all.
function bodyOf(recording: RecordingFile, start: number, end: number): ReadableStream | null {
  if (recording.bytes === 0) {
    return null;
  }

  return Readable.toWeb(recording.handle.createReadStream({ start, end, autoClose: true })) as ReadableStream;
}
