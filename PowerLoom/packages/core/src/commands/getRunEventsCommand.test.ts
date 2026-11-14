import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { getRunEventsCommand } from "./getRunEventsCommand";
import { runCommand } from "./runCommand";

// A run found in the vault, with an empty trace; the trace asked for is recorded.
function tracing(traced: string[]): CommandContext {
  const query = { select: () => query, from: () => query, leftJoin: () => query, where: async () => [{ run: {}, task: null }] };
  const usage = { trace: async (runId: string) => { traced.push(runId); return []; } };

  return { actor: "agent", db: query, usage } as unknown as CommandContext;
}

describe("run_events", () => {
  it("reads the run named by run, and still by its old name id", async () => {
    const traced: string[] = [];

    await runCommand(getRunEventsCommand, tracing(traced), { run: 2716, vault: "work-projects" });
    await runCommand(getRunEventsCommand, tracing(traced), { id: 2717, vault: "work-projects" });

    assert.deepEqual(traced, ["2716", "2717"]);
  });

  it("asks for the run when neither run nor id is given", async () => {
    const traced: string[] = [];

    const outcome = await runCommand(getRunEventsCommand, tracing(traced), { vault: "work-projects" });

    assert.deepEqual(outcome, { ok: false, error: "Name the run: run, e.g. 2716 for RUN-2716." });
    assert.equal(traced.length, 0);
  });
});
