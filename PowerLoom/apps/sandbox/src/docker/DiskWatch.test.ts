import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ContainerExec } from "./ContainerExec";
import { DiskWatch } from "./DiskWatch";

// An exec whose `du` answers the next of `answers` (a total in megabytes, or the output as it is), and counts its calls;
// the scan of deleted-but-open files answers `deletedOpen` (its output as the script prints it).
class FakeDu {
  calls = 0;

  constructor(
    private readonly answers: (number | { stdout: string; exitCode: number; stderr?: string })[],
    private readonly deletedOpen = { stdout: "0\n", exitCode: 0, stderr: "" },
  ) {}

  async run(argv: string[]): Promise<{ exitCode: number; stdout: Buffer; stderr: string }> {
    if (argv[0] !== "du") {
      return { exitCode: this.deletedOpen.exitCode, stdout: Buffer.from(this.deletedOpen.stdout), stderr: this.deletedOpen.stderr };
    }

    const answer = this.answers[Math.min(this.calls++, this.answers.length - 1)];

    return typeof answer === "number" ? { exitCode: 0, stdout: Buffer.from(`${answer}\ttotal\n`), stderr: "" } : { exitCode: answer.exitCode, stdout: Buffer.from(answer.stdout), stderr: answer.stderr ?? "" };
  }
}

const watchOver = (exec: FakeDu) => new DiskWatch(exec as unknown as ContainerExec, 100, ["/workspace"]);

describe("DiskWatch", () => {
  it("measures when it is due, once a minute", async () => {
    const exec = new FakeDu([10]);
    const watch = watchOver(exec);

    await watch.check();
    await watch.check();
    await watch.check();

    assert.equal(exec.calls, 1);
  });

  it("measures now when asked, whenever it measured last, and says what is over the cap", async () => {
    const exec = new FakeDu([10, 500]);
    const watch = watchOver(exec);

    await watch.check();

    const rechecked = await watch.recheck();

    assert.deepEqual(rechecked, { kind: "over", reason: "the workspace uses 500 MB, over its 100 MB cap" });
    assert.equal(exec.calls, 2);
  });

  it("takes a total from du although it could not read a folder (exit code 1)", async () => {
    const exec = new FakeDu([{ stdout: "40\t/workspace\n40\ttotal\n", exitCode: 1, stderr: "du: cannot read directory" }]);

    assert.equal((await watchOver(exec).recheck()).kind, "within");
  });

  it("says the size is unknown when du printed no total", async (context) => {
    context.mock.method(console, "warn", () => undefined);

    const exec = new FakeDu([{ stdout: "", exitCode: 126, stderr: "Cannot fork" }]);

    assert.deepEqual(await watchOver(exec).recheck(), { kind: "unknown", reason: "du printed no total (exit code 126): Cannot fork" });
  });

  it("takes a folder of the workspace du may not read as over the cap at once, however little it saw", async () => {
    const exec = new FakeDu([{ stdout: "40\t/workspace\n40\ttotal\n", exitCode: 1, stderr: "du: cannot read directory '/workspace/x': Permission denied" }]);
    const watch = watchOver(exec);
    const reading = await watch.recheck();

    assert.match(reading.kind === "over" ? reading.reason : "", /hides data.*cannot read directory '\/workspace\/x': Permission denied.*over its 100 MB cap/);
    assert.equal((await watch.check()).ok, false);
  });

  it("is over the cap when du measured over it, although the scan for deleted files failed", async () => {
    const failed = { stdout: "", exitCode: 1, stderr: "PermissionError" };
    const watch = new DiskWatch(new FakeDu([500], failed) as unknown as ContainerExec, 100, ["/workspace"]);

    assert.equal((await watch.recheck()).kind, "over");
  });

  it("is over the cap when du measured over it, although a later exec failed", async () => {
    const exec = {
      run: async (argv: string[]) => {
        if (argv[0] !== "du") {
          throw new Error("socket hang up");
        }

        return { exitCode: 0, stdout: Buffer.from("500\ttotal\n"), stderr: "" };
      },
    };
    const watch = new DiskWatch(exec as unknown as ContainerExec, 100, ["/workspace"]);

    assert.equal((await watch.recheck()).kind, "over");
  });

  it("refuses no command when the size is unknown, warns once for the stretch, and says when it measured again", async (context) => {
    const warn = context.mock.method(console, "warn", () => undefined);
    const log = context.mock.method(console, "log", () => undefined);
    const failed = { stdout: "", exitCode: 126, stderr: "Cannot fork" };
    const watch = watchOver(new FakeDu([failed, failed, 10]));

    assert.equal((await watch.check()).ok, true);
    assert.equal((await watch.checkNow()).ok, true);
    assert.equal((await watch.checkNow()).ok, true);
    assert.equal(warn.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls.map((call) => call.arguments[0]), ["the workspace was measured again after 2 unknowns"]);
  });

  it("keeps refusing commands over the cap when the next size is unknown", async (context) => {
    context.mock.method(console, "warn", () => undefined);

    const watch = watchOver(new FakeDu([500, { stdout: "", exitCode: 126, stderr: "Cannot fork" }]));

    await watch.checkNow();

    assert.equal((await watch.checkNow()).ok, false);
  });

  it("says the container is gone when Docker does", async () => {
    const gone = { run: async () => { throw Object.assign(new Error("no such container"), { statusCode: 404 }); } };
    const watch = new DiskWatch(gone as unknown as ContainerExec, 100, ["/workspace"]);

    assert.deepEqual(await watch.recheck(), { kind: "gone" });
  });

  it("adds the blocks of files deleted while held open, each file once", async () => {
    const sixtyMb = { stdout: `${60 * 1024 * 1024}\n`, exitCode: 0, stderr: "" };
    const watch = new DiskWatch(new FakeDu([50], sixtyMb) as unknown as ContainerExec, 100, ["/workspace"]);
    const rechecked = await watch.recheck();

    assert.deepEqual(rechecked, { kind: "over", reason: "the workspace uses 110 MB, over its 100 MB cap" });
  });

  it("says the size is unknown when the scan for deleted files that are still open printed no size", async (context) => {
    context.mock.method(console, "warn", () => undefined);

    const failed = { stdout: "", exitCode: 1, stderr: "Traceback\nOSError: [Errno 5] Input/output error" };
    const watch = new DiskWatch(new FakeDu([5], failed) as unknown as ContainerExec, 100, ["/workspace"]);
    const reading = await watch.recheck();

    assert.match(reading.kind === "unknown" ? reading.reason : "", /scan for deleted files that are still open printed no size \(exit code 1\): OSError: \[Errno 5\] Input\/output error/);
  });

  it("counts the mounted worktree and git dir without taking a folder it may not read as hidden or unknown", async () => {
    const unreadable = { stdout: "95\ttotal\n", exitCode: 1, stderr: "du: cannot read directory '/wt/root-owned': Permission denied" };
    const within = new DiskWatch(new FakeDu([5, unreadable]) as unknown as ContainerExec, 100, ["/workspace"], ["/wt", "/run"]);
    const over = new DiskWatch(new FakeDu([10, unreadable]) as unknown as ContainerExec, 100, ["/workspace"], ["/wt", "/run"]);

    assert.deepEqual(await within.recheck(), { kind: "within" });
    assert.deepEqual(await over.recheck(), { kind: "over", reason: "the workspace uses 105 MB, over its 100 MB cap" });
  });

  it("exposes the megabytes of the last size it could measure, and none after an unknown one", async (context) => {
    context.mock.method(console, "warn", () => undefined);

    const failed = { stdout: "", exitCode: 126, stderr: "Cannot fork" };
    const watch = watchOver(new FakeDu([30, failed]));

    await watch.recheck();

    assert.equal(watch.lastMegabytes, 30);

    await watch.recheck();

    assert.equal(watch.lastMegabytes, null);
  });
});
