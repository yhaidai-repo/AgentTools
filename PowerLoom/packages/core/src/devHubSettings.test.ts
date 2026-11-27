import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readDevHubSettings, readDevHubView } from "./settings";

// The config table as one key → value map: what readValue reaches.
function fakeConfigDb(store: Map<string, unknown>): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }) } as unknown as PowerLoomDb;
}

const INSTALLED = { DEVHUB_URL: "http://host.docker.internal:47811/", DEVHUB_TOKEN: "installed-token" };
const INSTALLED_URL = "http://host.docker.internal:47811";

function storedDevHub(value: Record<string, unknown>): PowerLoomDb {
  return fakeConfigDb(new Map<string, unknown>([["vault:docs:localStack", value]]));
}

describe("readDevHubSettings: the DevHub installed with PowerLoom", () => {
  it("is on, with the installation's address and token, for a vault that saved nothing", async () => {
    const settings = await readDevHubSettings(fakeConfigDb(new Map()), "docs", INSTALLED);

    assert.deepEqual(settings, { enabled: true, url: INSTALLED_URL, token: "installed-token", buildUnpushedBranches: false });
  });

  it("is on for a vault that saved neither a switch nor its own connection", async () => {
    const settings = await readDevHubSettings(storedDevHub({ enabled: null, url: "", token: "", buildUnpushedBranches: true }), "docs", INSTALLED);

    assert.deepEqual(settings, { enabled: true, url: INSTALLED_URL, token: "installed-token", buildUnpushedBranches: true });
  });

  it("stays off for a vault that switched it off", async () => {
    const settings = await readDevHubSettings(storedDevHub({ enabled: false, url: "", token: "" }), "docs", INSTALLED);

    assert.equal(settings.enabled, false);
    assert.equal(settings.token, "installed-token");
  });

  it("gives way to the vault's own address and token", async () => {
    const settings = await readDevHubSettings(storedDevHub({ enabled: true, url: "http://other:1", token: "own" }), "docs", INSTALLED);

    assert.deepEqual([settings.url, settings.token], ["http://other:1", "own"]);
  });

  it("keeps the vault's own token at the installation's address", async () => {
    const settings = await readDevHubSettings(storedDevHub({ url: "", token: "own" }), "docs", INSTALLED);

    assert.deepEqual([settings.url, settings.token], [INSTALLED_URL, "own"]);
  });

  it("gives its token to a vault that saved the same address without one", async () => {
    const settings = await readDevHubSettings(storedDevHub({ enabled: true, url: INSTALLED_URL, token: "" }), "docs", INSTALLED);

    assert.equal(settings.token, "installed-token");
  });

  it("never sends its token to another address", async () => {
    const settings = await readDevHubSettings(storedDevHub({ url: "http://other:1", token: "" }), "docs", INSTALLED);

    assert.deepEqual([settings.url, settings.token], ["http://other:1", ""]);
  });

  it("changes nothing while it is not installed or incomplete", async () => {
    for (const env of [{}, { DEVHUB_URL: "", DEVHUB_TOKEN: "" }, { DEVHUB_URL: INSTALLED_URL }, { DEVHUB_TOKEN: "t" }]) {
      const settings = await readDevHubSettings(fakeConfigDb(new Map()), "docs", env);

      assert.deepEqual(settings, { enabled: false, url: INSTALLED_URL, token: "", buildUnpushedBranches: false });
    }
  });
});

describe("readDevHubView: what the DevHub form shows", () => {
  it("says a vault uses the installation, without any token", async () => {
    const view = await readDevHubView(fakeConfigDb(new Map()), "docs", INSTALLED);

    assert.deepEqual(view, { enabled: true, url: INSTALLED_URL, buildUnpushedBranches: false, hasToken: true, ownUrl: "", hasOwnToken: false, installationUrl: INSTALLED_URL, usesInstallation: true });
  });

  it("says a vault overrides it", async () => {
    const view = await readDevHubView(storedDevHub({ enabled: true, url: "http://other:1", token: "own" }), "docs", INSTALLED);

    assert.deepEqual([view.usesInstallation, view.installationUrl, view.ownUrl, view.hasOwnToken], [false, INSTALLED_URL, "http://other:1", true]);
    assert.ok(!("token" in view));
  });

  it("shows the installation to an app that is only told there is a token", async () => {
    const view = await readDevHubView(fakeConfigDb(new Map()), "docs", { DEVHUB_URL: INSTALLED_URL, DEVHUB_TOKEN_SET: "true" });

    assert.deepEqual([view.enabled, view.hasToken, view.installationUrl, view.usesInstallation], [true, true, INSTALLED_URL, true]);
  });

  it("knows no installation without one", async () => {
    const view = await readDevHubView(fakeConfigDb(new Map()), "docs", {});

    assert.deepEqual([view.enabled, view.hasToken, view.installationUrl, view.usesInstallation], [false, false, null, false]);
  });
});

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
