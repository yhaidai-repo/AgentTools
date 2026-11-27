import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { PROBE_FAILURE_SECONDS } from "./constants";
import type { DenoTool } from "./DenoTool";
import { ToolchainProbe } from "./ToolchainProbe";

const NO_DENO = { ok: false as const, error: 'Couldn\'t start Deno ("deno").', lasting: false };

// A Deno that never starts, counting how often it was asked to.
function brokenDeno(hasTimeLeft = true) {
  const asked: string[][] = [];
  const deno = { hasTimeLeft, timeoutSeconds: 60, run: async (args: string[]) => (asked.push(args), NO_DENO) };

  return { asked, deno: deno as unknown as DenoTool };
}

describe("a probe of the toolchain that failed", () => {
  beforeEach(() => mock.timers.enable({ apis: ["Date"] }));
  afterEach(() => mock.timers.reset());

  it("is answered again for a while without starting Deno, then tried again", async () => {
    const probe = new ToolchainProbe(tmpdir());
    const { asked, deno } = brokenDeno();

    await probe.current(deno);
    mock.timers.tick(PROBE_FAILURE_SECONDS * 1000 - 1);

    assert.deepEqual(await probe.current(deno), NO_DENO);
    assert.equal(asked.length, 1);

    mock.timers.tick(1);
    await probe.current(deno);

    assert.equal(asked.length, 2);
  });

  it("isn't kept when the load's deadline cut it: that says nothing about the toolchain", async () => {
    const probe = new ToolchainProbe(tmpdir());
    const { asked, deno } = brokenDeno(false);

    await probe.current(deno);
    await probe.current(deno);

    assert.equal(asked.length, 2);
  });
});
