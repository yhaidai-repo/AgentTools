import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { notConnectedMessage } from "./notConnectedMessage";
import { readVaultIntegrations } from "./vaultIntegrations";

// Each read of a setting takes the next stored value: Azure DevOps first, then GitHub.
function dbWithSettings(...values: unknown[]): PowerLoomDb {
  const remaining = [...values];
  const next = async () => {
    const value = remaining.shift();

    return value === undefined ? [] : [{ value }];
  };

  return { select: () => ({ from: () => ({ where: next }) }) } as unknown as PowerLoomDb;
}

const ADO = { enabled: true, orgUrl: "https://dev.azure.com/org", project: "proj", team: "team", user: "me@example.com", pat: "token" };
const GITHUB = { enabled: true, token: "ghp", owner: "org", login: "me" };

describe("readVaultIntegrations", () => {
  it("has neither integration in a vault that never saved one", async () => {
    assert.deepEqual(await readVaultIntegrations(dbWithSettings(), "demo"), { ado: false, github: false });
  });

  it("has Azure DevOps and GitHub when both are on and complete", async () => {
    assert.deepEqual(await readVaultIntegrations(dbWithSettings(ADO, GITHUB), "work"), { ado: true, github: true });
  });

  it("has neither integration while it is switched off or incomplete", async () => {
    const adoOff = { ...ADO, enabled: false };
    const githubWithoutLogin = { ...GITHUB, login: "" };

    assert.deepEqual(await readVaultIntegrations(dbWithSettings(adoOff, githubWithoutLogin), "demo"), { ado: false, github: false });
  });
});

describe("notConnectedMessage", () => {
  it("names the system and the vault in one sentence", () => {
    assert.equal(notConnectedMessage("Azure DevOps", "demo"), "Azure DevOps isn't connected in vault demo.");
  });
});
