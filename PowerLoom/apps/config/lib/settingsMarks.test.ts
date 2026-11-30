import assert from "node:assert/strict";
import test from "node:test";
import type { LocalMongoSettings, LocalSqlSettings, ReadAzureSettings, ReadSqlSettings } from "@powerloom/core";
import { marksOf, type MarkInputs } from "./settingsMarks";

const NO_AZURE: ReadAzureSettings = { enabledKinds: {}, resources: [], subscription: "" };

function inputs(changes: Partial<MarkInputs>): MarkInputs {
  return {
    adoActive: false,
    gitHubActive: false,
    repos: [],
    readSql: { enabled: false, connections: [] } as unknown as ReadSqlSettings,
    localSql: { enabled: false, connections: [] } as unknown as LocalSqlSettings,
    localMongo: { enabled: false, connections: [] } as unknown as LocalMongoSettings,
    readAzure: NO_AZURE,
    devHubOn: false,
    providers: [],
    ...changes,
  };
}

test("lights Integrations for Azure access or Service Bus (Data stays off for them)", () => {
  const accessOn = inputs({ readAzure: { ...NO_AZURE, enabledKinds: { azureAccess: true } } });
  const serviceBusOn = inputs({ readAzure: { ...NO_AZURE, enabledKinds: { serviceBus: true } } });

  assert.equal(marksOf(accessOn, false).integrations?.dot, "ok");
  assert.equal(marksOf(serviceBusOn, false).integrations?.dot, "ok");
  assert.equal(marksOf(accessOn, false).data?.dot, "off");
  assert.equal(marksOf(inputs({}), false).integrations?.dot, "off");
});

test("lights Data, not Integrations, for Cosmos DB or Mongo accounts", () => {
  const cosmosOn = inputs({ readAzure: { ...NO_AZURE, enabledKinds: { cosmos: true } } });
  const mongoOn = inputs({ readAzure: { ...NO_AZURE, enabledKinds: { mongo: true } } });

  assert.equal(marksOf(cosmosOn, false).data?.dot, "ok");
  assert.equal(marksOf(mongoOn, false).data?.dot, "ok");
  assert.equal(marksOf(cosmosOn, false).integrations?.dot, "off");
});

test("lights Data for Read SQL, Local SQL or Local Mongo", () => {
  assert.equal(marksOf(inputs({ readSql: { enabled: true, connections: [] } as unknown as ReadSqlSettings }), false).data?.dot, "ok");
  assert.equal(marksOf(inputs({ localSql: { enabled: true, connections: [] } as unknown as LocalSqlSettings }), false).data?.dot, "ok");
  assert.equal(marksOf(inputs({ localMongo: { enabled: true, connections: [] } as unknown as LocalMongoSettings }), false).data?.dot, "ok");
});

test("pulses Sync amber for a mailbox that can't be read in a vault without Azure DevOps or GitHub, and is off while all is well there", () => {
  assert.equal(marksOf(inputs({}), true).sync?.dot, "warn");
  assert.equal(marksOf(inputs({}), false).sync?.dot, "off");
  assert.equal(marksOf(inputs({ adoActive: true }), false).sync?.dot, "ok");
});
