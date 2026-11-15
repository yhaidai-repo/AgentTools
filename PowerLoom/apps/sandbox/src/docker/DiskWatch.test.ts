import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ContainerExec } from "./ContainerExec";
import { DiskWatch } from "./DiskWatch";

// An exec whose `du` answers the next of `answers` (a total in megabytes, or the output as it is), and counts its calls.
class FakeDu {
  calls = 0;

  constructor(private readonly answers: (number | { stdout: string; exitCode: number; stderr?: string })[]) {}

  async run(): Promise<{ exitCode: number; stdout: Buffer; stderr: string }> {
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
});
