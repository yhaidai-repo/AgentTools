import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import type { RecordingFile } from "./models/RecordingFile";
import { recordingResponse, requestedRange } from "./recordingResponse";

const folder = mkdtempSync(join(tmpdir(), "recording-response-"));

async function recording(kind: RecordingFile["kind"], file: string, content: string, contentType: string): Promise<RecordingFile> {
  const path = join(folder, file);

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);

  return { handle: await open(path), caseName: "login", file, kind, bytes: content.length, contentType };
}

describe("requestedRange", () => {
  it("reads one range, an open end and a suffix", () => {
    assert.deepEqual(requestedRange("bytes=0-3", 10), { kind: "part", start: 0, end: 3 });
    assert.deepEqual(requestedRange("bytes=4-", 10), { kind: "part", start: 4, end: 9 });
    assert.deepEqual(requestedRange("bytes=-3", 10), { kind: "part", start: 7, end: 9 });
    assert.deepEqual(requestedRange("bytes=8-99", 10), { kind: "part", start: 8, end: 9 });
  });

  it("gives the whole file without a header, for several ranges or a malformed one", () => {
    const headers = [null, "bytes=0-1,4-5", "items=0-1", "bytes=-"];

    assert.deepEqual(headers.map((header) => requestedRange(header, 10).kind), ["whole", "whole", "whole", "whole"]);
  });

  it("is unsatisfiable past the end or backwards", () => {
    assert.equal(requestedRange("bytes=10-", 10).kind, "unsatisfiable");
    assert.equal(requestedRange("bytes=5-2", 10).kind, "unsatisfiable");
    assert.equal(requestedRange("bytes=-0", 10).kind, "unsatisfiable");
  });
});

describe("recordingResponse", () => {
  it("plays a video inline from its open handle and closes it once streamed", async () => {
    const video = await recording("video", "video.webm", "0123456789", "video/webm");
    const whole = await recordingResponse(video, null);

    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("accept-ranges"), "bytes");
    assert.equal(whole.headers.get("content-disposition"), "inline");
    assert.equal(await whole.text(), "0123456789");
    await assert.rejects(video.handle.stat(), /closed|EBADF/);
  });

  it("serves the part a seek asks for", async () => {
    const part = await recordingResponse(await recording("video", "video.webm", "0123456789", "video/webm"), "bytes=2-5");

    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(part.headers.get("content-length"), "4");
    assert.equal(await part.text(), "2345");
  });

  it("downloads a trace under its case's name, and closes the handle of a range past the end", async () => {
    const download = await recordingResponse(await recording("trace", "nested/trace.zip", "zip", "application/zip"), null);
    const trace = await recording("trace", "trace.zip", "zip", "application/zip");
    const refused = await recordingResponse(trace, "bytes=9-");

    assert.equal(download.headers.get("content-disposition"), 'attachment; filename="login-trace.zip"');
    await download.body?.cancel();
    assert.equal(refused.status, 416);
    await assert.rejects(trace.handle.stat(), /closed|EBADF/);
  });
});
