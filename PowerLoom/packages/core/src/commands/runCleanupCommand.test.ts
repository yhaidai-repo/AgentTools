import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CleanupReport } from "../models/CleanupReport";
import type { CommandContext } from "../models/CommandContext";
import type { Outcome } from "../models/Outcome";
import { runCleanupCommand } from "./runCleanupCommand";
import { runCommand } from "./runCommand";

const REPORT: CleanupReport = {
  ranAt: "2026-11-08T12:00:00Z",
  dryRun: true,
  stores: [
    { store: "sql-snapshots", items: 2, bytes: 4096, note: null, targets: [{ target: ".sql-snapshots/shop/20260901T000000Z", bytes: 2048, ageDays: 68 }], moreTargets: 1 },
    { store: "sql-backups", items: 0, bytes: 0, note: "the sandbox service isn't set (SANDBOX_URL, SANDBOX_TOKEN)", targets: [], moreTargets: 0 },
  ],
  errors: [],
};

// The port's two cleanup calls, remembering which one ran.
function contextOf(preview: Outcome<CleanupReport>, calls: string[]): CommandContext {
  const powerloom = {
    runCleanup: async () => {
      calls.push("run");

      return { ok: true, value: undefined } as Outcome;
    },
    previewCleanup: async () => {
      calls.push("preview");

      return preview;
    },
  };

  return { powerloom } as unknown as CommandContext;
}

describe("cleanup.run", () => {
  it("starts the cleanup with the saved settings when no preview is asked for", async () => {
    const calls: string[] = [];

    const result = await runCommand(runCleanupCommand, contextOf({ ok: true, value: REPORT }, calls), { vault: "docs" });

    assert.deepEqual(calls, ["run"]);
    assert.equal(result.ok && result.value.report, undefined);
    assert.match(result.ok ? result.value.message : "", /Cleanup started/);
  });

  it("starts the cleanup when preview is false", async () => {
    const calls: string[] = [];

    await runCommand(runCleanupCommand, contextOf({ ok: true, value: REPORT }, calls), { vault: "docs", preview: false });

    assert.deepEqual(calls, ["run"]);
  });

  it("only lists the targets, deleting nothing, when preview is true", async () => {
    const calls: string[] = [];

    const result = await runCommand(runCleanupCommand, contextOf({ ok: true, value: REPORT }, calls), { vault: "docs", preview: true });

    assert.deepEqual(calls, ["preview"]);
    assert.ok(result.ok);
    assert.equal(result.value.report, REPORT);
    assert.match(result.value.message, /2 item\(s\)/);
    assert.match(result.value.message, /Nothing was deleted/);
  });

  it("passes a failed preview through", async () => {
    const calls: string[] = [];

    const result = await runCommand(runCleanupCommand, contextOf({ ok: false, error: "no such vault" }, calls), { vault: "docs", preview: true });

    assert.deepEqual(result, { ok: false, error: "no such vault" });
  });

  it("refuses a preview flag that is not a boolean", async () => {
    const result = await runCommand(runCleanupCommand, contextOf({ ok: true, value: REPORT }, []), { vault: "docs", preview: "yes" });

    assert.equal(result.ok, false);
  });
});
