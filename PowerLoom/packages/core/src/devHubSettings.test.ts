import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readDevHubSettings } from "./settings";

// The config table as one key → value map: what readValue reaches.
function fakeConfigDb(store: Map<string, unknown>): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }) } as unknown as PowerLoomDb;
}

describe("readDevHubSettings: Build unpushed PowerLoom branches on this PC", () => {
  it("is off for a vault that saved nothing", async () => {
    const settings = await readDevHubSettings(fakeConfigDb(new Map()), "docs");

    assert.equal(settings.buildUnpushedBranches, false);
  });

  it("is off for a vault whose saved DevHub settings come from before the setting", async () => {
    const store = new Map<string, unknown>([["vault:docs:localStack", { enabled: true, url: "http://devhub:1", token: "t" }]]);

    const settings = await readDevHubSettings(fakeConfigDb(store), "docs");

    assert.equal(settings.enabled, true);
    assert.equal(settings.buildUnpushedBranches, false);
  });

  it("is on only when the saved value is the boolean true", async () => {
    const on = new Map<string, unknown>([["vault:docs:localStack", { buildUnpushedBranches: true }]]);
    const text = new Map<string, unknown>([["vault:docs:localStack", { buildUnpushedBranches: "true" }]]);

    assert.equal((await readDevHubSettings(fakeConfigDb(on), "docs")).buildUnpushedBranches, true);
    assert.equal((await readDevHubSettings(fakeConfigDb(text), "docs")).buildUnpushedBranches, false);
  });
});
