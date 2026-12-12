import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type Docker from "dockerode";
import { ended, exitCodeOf, sendStdin } from "./execStreams";

function execInspecting(...answers: { Running: boolean; ExitCode: number | null }[]): { exec: Docker.Exec; reads: () => number } {
  let reads = 0;
  const exec = { inspect: async () => answers[Math.min(reads++, answers.length - 1)] };

  return { exec: exec as unknown as Docker.Exec, reads: () => reads };
}

describe("exitCodeOf", () => {
  it("waits for a process that Docker still lists as running", async () => {
    const { exec, reads } = execInspecting({ Running: true, ExitCode: null }, { Running: true, ExitCode: null }, { Running: false, ExitCode: 3 });

    assert.equal(await exitCodeOf(exec), 3);
    assert.equal(reads(), 3);
  });

  it("answers -1 when Docker gives no exit code", async () => {
    const { exec } = execInspecting({ Running: false, ExitCode: null });

    assert.equal(await exitCodeOf(exec), -1);
  });
});

describe("sendStdin", () => {
  it("ends the process's input when the source ends", async () => {
    const stream = new PassThrough();
    const source = new PassThrough();
    const received: Buffer[] = [];

    stream.on("data", (chunk: Buffer) => received.push(chunk));
    sendStdin(stream, source);
    source.end("tar bytes");
    await ended(stream, 1_000);

    assert.equal(Buffer.concat(received).toString("utf8"), "tar bytes");
  });

  it("fails at once, not at the deadline, when the source fails", async () => {
    const stream = new PassThrough();
    const source = new PassThrough();
    const waiting = ended(stream, 60_000);

    sendStdin(stream, source);
    source.destroy(new Error("upload aborted"));

    await assert.rejects(waiting, /upload aborted/);
  });

  it("fails at once when the source is closed before its end", async () => {
    const stream = new PassThrough();
    const source = new PassThrough();
    const waiting = ended(stream, 60_000);

    sendStdin(stream, source);
    source.destroy();

    await assert.rejects(waiting);
  });
});
