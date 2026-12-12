import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { RecordingFile } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { recordingResponse, requestedRange, runRecordingResponse } from "./recordingResponse";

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

describe("runRecordingResponse", () => {
  const root = mkdtempSync(join(tmpdir(), "recording-route-"));
  const outside = mkdtempSync(join(tmpdir(), "recording-outside-"));
  const originalRoot = process.env.BROWSER_RECORDINGS;
  const originalPrefix = process.env.POWERLOOM_OWNER_PREFIX;

  before(() => {
    process.env.BROWSER_RECORDINGS = root;
    delete process.env.POWERLOOM_OWNER_PREFIX;
    mkdirSync(join(root, "powerloom-run-7", "login"), { recursive: true });
    writeFileSync(join(root, "powerloom-run-7", "login", "video-1.webm"), "0123456789");
    writeFileSync(join(outside, "video.webm"), "outside");
    symlinkSync(outside, join(root, "powerloom-run-7", "linked"), "junction");
  });

  after(() => {
    restore("BROWSER_RECORDINGS", originalRoot);
    restore("POWERLOOM_OWNER_PREFIX", originalPrefix);
  });

  it("serves a part of a video of the run's vault with 206 so the player can seek", async () => {
    const response = await runRecordingResponse(runInVault(true), "main", 7, "login", ["video-1.webm"], "bytes=2-5");

    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(await response.text(), "2345");
  });

  it("serves the whole file without a range, and refuses a range past its end", async () => {
    const whole = await runRecordingResponse(runInVault(true), "main", 7, "login", ["video-1.webm"], null);
    const past = await runRecordingResponse(runInVault(true), "main", 7, "login", ["video-1.webm"], "bytes=10-");

    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("accept-ranges"), "bytes");
    await whole.body?.cancel();
    assert.equal(past.status, 416);
  });

  it("is not found for a run of another vault, without a vault or with a run id that is no number", async () => {
    const otherVault = await runRecordingResponse(runInVault(false), "other", 7, "login", ["video-1.webm"], null);
    const noVault = await runRecordingResponse(runInVault(true), null, 7, "login", ["video-1.webm"], null);
    const noRun = await runRecordingResponse(runInVault(true), "main", Number.NaN, "login", ["video-1.webm"], null);

    assert.deepEqual([otherVault.status, noVault.status, noRun.status], [404, 404, 404]);
  });

  it("is not found for a path that leaves the run's folder, a hidden part, another extension or a link out of the volume", async () => {
    const refused: [string, string[]][] = [
      ["login", ["..", "..", "powerloom-run-8", "video.webm"]],
      ["..", ["video.webm"]],
      ["login", [".video.webm"]],
      ["login", ["notes.txt"]],
      ["linked", ["video.webm"]],
      ["login", ["missing.webm"]],
    ];
    const statuses = await Promise.all(refused.map(async ([caseName, file]) => (await runRecordingResponse(runInVault(true), "main", 7, caseName, file, null)).status));

    assert.deepEqual(statuses, refused.map(() => 404));
  });
});

// The run query answers with a row when the run belongs to the vault.
function runInVault(isInVault: boolean): PowerLoomDb {
  const rows = isInVault ? [{ id: 7 }] : [];
  const query = { leftJoin: () => query, where: () => query, limit: async () => rows };

  return { select: () => ({ from: () => query }) } as unknown as PowerLoomDb;
}

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
