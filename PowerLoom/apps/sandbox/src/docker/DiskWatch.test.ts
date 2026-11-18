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

    assert.equal(rechecked.ok, false);
    assert.equal(exec.calls, 2);
    assert.equal(watch.overCapReason, "the workspace uses 500 MB, over its 100 MB cap");
  });

  it("takes a total from du although it could not read a folder (exit code 1)", async () => {
    const exec = new FakeDu([{ stdout: "40\t/workspace\n40\ttotal\n", exitCode: 1, stderr: "du: cannot read directory" }]);

    assert.equal((await watchOver(exec).recheck()).ok, true);
  });

  it("throws when du printed no total, so the caller can take the sandbox as over the cap", async () => {
    const exec = new FakeDu([{ stdout: "", exitCode: 126, stderr: "Cannot fork" }]);

    await assert.rejects(watchOver(exec).recheck(), /du printed no total \(exit code 126\): Cannot fork/);
  });

  it("takes a folder du may not read as a failed measurement, however much it printed", async () => {
    const exec = new FakeDu([{ stdout: "40\t/workspace\n40\ttotal\n", exitCode: 1, stderr: "du: cannot read directory '/workspace/x': Permission denied" }]);

    await assert.rejects(watchOver(exec).recheck(), /du could not read everything \(exit code 1\): du: cannot read directory '\/workspace\/x': Permission denied/);
  });

  it("adds the blocks of files deleted while held open, each file once", async () => {
    const sixtyMb = { stdout: `${60 * 1024 * 1024}\n`, exitCode: 0, stderr: "" };
    const watch = new DiskWatch(new FakeDu([50], sixtyMb) as unknown as ContainerExec, 100, ["/workspace"]);
    const rechecked = await watch.recheck();

    assert.equal(rechecked.ok, false);
    assert.equal(watch.overCapReason, "the workspace uses 110 MB, over its 100 MB cap");
  });

  it("throws when the scan for deleted files that are still open printed no size", async () => {
    const failed = { stdout: "", exitCode: 1, stderr: "Traceback\nOSError: [Errno 5] Input/output error" };
    const watch = new DiskWatch(new FakeDu([5], failed) as unknown as ContainerExec, 100, ["/workspace"]);

    await assert.rejects(watch.recheck(), /scan for deleted files that are still open printed no size \(exit code 1\): OSError: \[Errno 5\] Input\/output error/);
  });

  it("counts the mounted worktree and git dir without taking a folder it may not read as a failed measurement", async () => {
    const unreadable = { stdout: "5\ttotal\n", exitCode: 1, stderr: "du: cannot read directory '/wt/root-owned': Permission denied" };
    const watch = new DiskWatch(new FakeDu([10, unreadable]) as unknown as ContainerExec, 100, ["/workspace"], ["/wt", "/run"]);

    assert.equal((await watch.recheck()).ok, true);
    assert.equal(watch.overCapReason, "the workspace uses 15 MB, over its 100 MB cap");
  });
});
