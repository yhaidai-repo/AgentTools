import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DevHubState } from "@powerloom/core";
import { outsideWithDevHub } from "./outsideWithDevHub";

const AZURE = { component: "azure", tool: "read_azure", state: "ok" as const, detail: "last read 2026-11-27 10:00:00Z" };
const DEVHUB_READ = { component: "devhub", tool: "list_services", state: "ok" as const, detail: "last read 2026-11-27 10:00:00Z" };
const NOT_RUNNING: DevHubState = { kind: "not-running", headline: "DevHub isn't running.", howToStart: "Start it: run DevHub/Start-DevHub.ps1 in the AgentTools repo." };
const NOT_INSTALLED: DevHubState = { kind: "not-installed", headline: "DevHub isn't installed on this PC.", howToStart: null };
const RUNNING: DevHubState = { kind: "running", headline: "DevHub is running at x.", howToStart: null };

describe("outsideWithDevHub", () => {
  it("replaces DevHub's old last-read line with the fact that it isn't running, and how to start it", () => {
    const rows = outsideWithDevHub([DEVHUB_READ, AZURE], { state: NOT_RUNNING, isUsed: true });

    assert.deepEqual(rows, [AZURE, { component: "devhub", tool: "list_services", state: "degraded", detail: "DevHub isn't running." }]);
  });

  it("adds a DevHub row when agents never read it and the vault uses it", () => {
    const [row] = outsideWithDevHub([], { state: NOT_INSTALLED, isUsed: true });

    assert.deepEqual([row.component, row.state, row.detail], ["devhub", "degraded", "DevHub isn't installed on this PC."]);
  });

  it("never shows an old read of a DevHub that isn't installed as green, even in a vault that doesn't use DevHub", () => {
    const rows = outsideWithDevHub([DEVHUB_READ, AZURE], { state: NOT_INSTALLED, isUsed: false });

    assert.deepEqual(rows.filter((row) => row.component === "devhub").map((row) => [row.state, row.detail]), [["degraded", "DevHub isn't installed on this PC."]]);
  });

  it("adds no row to a vault that doesn't use DevHub and whose agents never read it", () => {
    const rows = [AZURE];

    assert.equal(outsideWithDevHub(rows, { state: NOT_INSTALLED, isUsed: false }), rows);
  });

  it("leaves the rows as they are while DevHub runs", () => {
    const rows = [DEVHUB_READ, AZURE];

    assert.equal(outsideWithDevHub(rows, { state: RUNNING, isUsed: true }), rows);
    assert.equal(outsideWithDevHub(rows, { state: RUNNING, isUsed: false }), rows);
    assert.equal(outsideWithDevHub(rows, null), rows);
  });
});
