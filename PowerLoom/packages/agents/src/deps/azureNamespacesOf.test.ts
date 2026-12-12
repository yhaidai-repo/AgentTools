import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReadAzureSettings } from "@powerloom/core";
import { azureNamespacesOf } from "./azureNamespacesOf";

const settings = (kinds: Record<string, boolean>): ReadAzureSettings => ({ enabledKinds: kinds, resources: [], subscription: "" });
const agent = (integrations: Record<string, boolean>) => (integration: string) => integrations[integration] === true;

describe("azureNamespacesOf", () => {
  it("serves nothing to an agent with both Azure switches off", () => {
    assert.deepEqual(azureNamespacesOf(settings({ azureAccess: true, cosmos: true }), agent({ azureAccess: false })), []);
  });

  it("serves the cosmos namespace only to an agent with the cosmos switch on", () => {
    const namespaces = azureNamespacesOf(settings({ azureAccess: true, cosmos: true }), agent({ readCosmos: true }));

    assert.deepEqual(namespaces, ["cosmos"]);
  });

  it("serves nothing when the vault has the kind off, whatever the agent says", () => {
    assert.deepEqual(azureNamespacesOf(settings({}), agent({ azureAccess: true, readCosmos: true })), []);
  });

  it("serves every namespace of the vault for a warm-up that allows every integration", () => {
    assert.ok(azureNamespacesOf(settings({ azureAccess: true, cosmos: true }), () => true).includes("cosmos"));
  });
});
