import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { describe, it } from "node:test";
import { Deadline } from "./Deadline";
import { DenoTool } from "./DenoTool";

// Node stands in for Deno: what is tested is how a command's end is read.
const tool = (timeoutSeconds = 30, path = process.execPath) => new DenoTool(path, tmpdir(), timeoutSeconds);
const run = (deno: DenoTool, code: string) => deno.run(["-e", code], tmpdir());

const HANG = "setInterval(() => {}, 1000)";
const RAN_OUT = /^The load ran out of its [\d.]+ seconds before this action was built/;

async function failureOf(deno: DenoTool, code: string) {
  const ran = await run(deno, code);

  assert.ok(!ran.ok);

  return ran;
}

describe("a build command", () => {
  it("gives what it printed", async () => {
    assert.deepEqual(await run(tool(), "console.log('done')"), { ok: true, value: "done\n" });
  });

  it("that fails by itself would fail again", async () => {
    const failure = await failureOf(tool(), "console.error('broken'); process.exit(3)");

    assert.deepEqual(failure, { ok: false, error: "broken", lasting: true });
  });

  it("in which Deno itself crashes may pass another time", async () => {
    const failure = await failureOf(tool(), "console.error('Deno has panicked. This is a bug in Deno.'); process.exit(101)");

    assert.equal(failure.lasting, false);
  });

  it("that hangs is stopped at its limit, and would hang again", async () => {
    const failure = await failureOf(tool(1), HANG);

    assert.deepEqual(failure, { ok: false, error: "Deno didn't finish within 1 seconds.", lasting: true });
  });

  it("that prints without end is stopped, and would again", async () => {
    const failure = await failureOf(tool(), "const text = 'x'.repeat(1024 * 1024); for (let i = 0; i < 20; i++) process.stdout.write(text)");

    assert.equal(failure.lasting, true);
  });

  it("stopped at the load's deadline may pass another time", async () => {
    const failure = await failureOf(tool().within(new Deadline(0.5)), HANG);

    assert.match(failure.error, RAN_OUT);
    assert.equal(failure.lasting, false);
  });

  it("isn't started once the deadline has passed", async () => {
    const failure = await failureOf(tool(30, "no-such-deno").within(new Deadline(0)), "");

    assert.match(failure.error, RAN_OUT);
    assert.equal(failure.lasting, false);
  });

  it("that can't be started says nothing about the action", async () => {
    const failure = await failureOf(tool(30, "no-such-deno"), "");

    assert.deepEqual(failure, { ok: false, error: `Couldn't start Deno ("no-such-deno").`, lasting: false });
  });

  it("that something else stops may pass another time", { skip: process.platform === "win32" && "Windows has no signals" }, async () => {
    const failure = await failureOf(tool(), "process.kill(process.pid, 'SIGKILL')");

    assert.equal(failure.lasting, false);
  });
});
