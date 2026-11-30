import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { outsideWithDevHub } from "./outsideWithDevHub";

const AZURE = { component: "azure", tool: "read_azure", state: "ok" as const, detail: "last read 2026-11-27 10:00:00Z" };
const DEVHUB_READ = { component: "devhub", tool: "list_services", state: "ok" as const, detail: "last read 2026-11-27 10:00:00Z" };
const NOT_RUNNING = { kind: "not-running" as const, headline: "DevHub isn't running.", howToStart: "Start it: run DevHub/Start-DevHub.ps1 in the AgentTools repo." };

describe("outsideWithDevHub", () => {
  it("replaces DevHub's old last-read line with the fact that it isn't running, and how to start it", () => {
    const rows = outsideWithDevHub([DEVHUB_READ, AZURE], NOT_RUNNING);

    assert.deepEqual(rows, [AZURE, { component: "devhub", tool: "list_services", state: "degraded", detail: "DevHub isn't running." }]);
  });

  it("adds a DevHub row when agents never read it", () => {
    const [row] = outsideWithDevHub([], { kind: "not-installed", headline: "DevHub isn't installed on this PC.", howToStart: null });

    assert.deepEqual([row.component, row.state, row.detail], ["devhub", "degraded", "DevHub isn't installed on this PC."]);
  });

  it("leaves the rows as they are while DevHub runs, or when the vault doesn't use it", () => {
    const rows = [DEVHUB_READ, AZURE];

    assert.equal(outsideWithDevHub(rows, { kind: "running", headline: "DevHub is running at x.", howToStart: null }), rows);
    assert.equal(outsideWithDevHub(rows, null), rows);
  });
});
