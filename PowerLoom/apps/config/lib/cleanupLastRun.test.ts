import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomClient } from "@powerloom/client";
import { loadCleanupLastRun } from "./cleanupLastRun";

const REPORT = { ranAt: "2026-11-18T03:00:00Z", dryRun: false, stores: [], errors: [], trigger: "schedule" as const, bytes: 6082150, items: 137 };

describe("the cleanup card's last run", () => {
  it("reads the vault's last report only", async () => {
    const asked: unknown[] = [];
    const client = { GET: async (url: string, options: unknown) => (asked.push([url, options]), { data: { vault: "work", dryRun: false, lastReport: REPORT } }) } as unknown as PowerLoomClient;

    assert.deepEqual(await loadCleanupLastRun("work", client), REPORT);
    assert.deepEqual(asked, [["/api/vaults/{vault}/cleanup", { params: { path: { vault: "work" } } }]]);
  });

  it("is null before the first run and while PowerLoom can't answer", async () => {
    const never = { GET: async () => ({ data: { vault: "work", dryRun: true, lastReport: null } }) } as unknown as PowerLoomClient;
    const down = { GET: async () => { throw new TypeError("fetch failed"); } } as unknown as PowerLoomClient;

    assert.equal(await loadCleanupLastRun("work", never), null);
    assert.equal(await loadCleanupLastRun("work", down), null);
  });
});
