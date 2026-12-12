import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { describe, it } from "node:test";
import { ContainerExec } from "./ContainerExec";
import { FakeExecDocker } from "./testing/FakeExecDocker";

function slowSink(received: Buffer[], delayMs: number): Writable {
  return new Writable({
    highWaterMark: 4,
    write(chunk: Buffer, _encoding, done) {
      received.push(chunk);
      setTimeout(done, delayMs);
    },
  });
}

describe("ContainerExec.run", () => {
  it("keeps the start and the end of an output over its cap, and still reports every chunk as it comes", async () => {
    const fake = new FakeExecDocker();
    const stream = new PassThrough();
    const seen: number[] = [];

    fake.answer = () => ({ stream, exitCode: 0 });
    setImmediate(() => {
      stream.write("a".repeat(100));
      stream.write("b".repeat(1000));
      stream.end("c".repeat(100));
    });

    const result = await new ContainerExec(fake.docker, "box").run(["noisy"], { deadlineMs: 5_000, maxBytes: 800, onStdout: (chunk) => seen.push(chunk.length) });
    const text = result.stdout.toString("utf8");

    assert.equal(seen.reduce((sum, length) => sum + length, 0), 1200);
    assert.match(text, /^a{100}\n\[\.\.\. \d+ bytes dropped \.\.\.\]\nb+c{100}$/);
    assert.ok(result.stdout.length < 900 + 60);
  });

  it("returns an output within its cap whole", async () => {
    const fake = new FakeExecDocker();

    fake.answer = () => ({ stdout: "hello", exitCode: 3 });

    const result = await new ContainerExec(fake.docker, "box").run(["echo"], { deadlineMs: 5_000 });

    assert.deepEqual([result.stdout.toString("utf8"), result.exitCode], ["hello", 3]);
  });
});

describe("ContainerExec.streamTo", () => {
  it("waits for a sink that takes its bytes slowly, and loses none", async () => {
    const fake = new FakeExecDocker();
    const stream = new PassThrough();
    const received: Buffer[] = [];
    const sink = slowSink(received, 1);
    let paused = false;

    fake.answer = () => ({ stream, exitCode: 0 });
    stream.on("pause", () => { paused = true; });
    setImmediate(() => {
      for (let index = 0; index < 100; index++) {
        stream.write("0123456789".repeat(100));
      }

      stream.end();
    });

    await new ContainerExec(fake.docker, "box").streamTo(["head"], sink, 5_000);

    assert.equal(paused, true, "the process's stream was held while the sink was full");
    assert.equal(Buffer.concat(received).toString("utf8"), "0123456789".repeat(10_000));
    assert.equal(sink.writableEnded, false, "the caller ends the sink");
  });

  it("does not let the process's stderr pile up", async () => {
    const fake = new FakeExecDocker();
    const stream = new PassThrough();
    let stderr = new PassThrough();

    fake.answer = () => ({ stream, exitCode: 0 });
    fake.docker.modem.demuxStream = ((_stream: PassThrough, _stdout: PassThrough, errors: PassThrough) => { stderr = errors; }) as never;
    setImmediate(() => {
      stderr.write(Buffer.alloc(100_000));
      stream.end();
    });

    await new ContainerExec(fake.docker, "box").streamTo(["head"], new PassThrough(), 5_000);

    assert.equal(stderr.writableNeedDrain, false);
    assert.equal(stderr.readableLength, 0);
  });

  it("stops the process's stream and ends quietly when the sink closes before the end", async () => {
    const fake = new FakeExecDocker();
    const stream = new PassThrough();
    const sink = new PassThrough();

    fake.answer = () => ({ stream, exitCode: 0 });
    setImmediate(() => {
      stream.write("some bytes");
      setImmediate(() => sink.destroy());
    });

    await new ContainerExec(fake.docker, "box").streamTo(["head"], sink, 60_000);

    assert.equal(stream.destroyed, true);
  });

  it("fails when the process's stream does not end by the deadline", async () => {
    const fake = new FakeExecDocker();

    fake.answer = () => ({ stream: new PassThrough(), exitCode: 0 });

    await assert.rejects(new ContainerExec(fake.docker, "box").streamTo(["head"], new PassThrough(), 50), /didn't end within 50 ms/);
  });
});
