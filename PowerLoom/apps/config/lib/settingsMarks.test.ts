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

test("lights Integrations for an Azure kind that agents may read (Data stays off for it)", () => {
  const azureOn = inputs({ readAzure: { ...NO_AZURE, enabledKinds: { cosmos: true } } });

  assert.equal(marksOf(azureOn, false).integrations?.dot, "ok");
  assert.equal(marksOf(azureOn, false).data?.dot, "off");
  assert.equal(marksOf(inputs({}), false).integrations?.dot, "off");
});

test("lights Data for Read SQL, Local SQL or Local Mongo", () => {
  assert.equal(marksOf(inputs({ readSql: { enabled: true, connections: [] } as unknown as ReadSqlSettings }), false).data?.dot, "ok");
  assert.equal(marksOf(inputs({ localSql: { enabled: true, connections: [] } as unknown as LocalSqlSettings }), false).data?.dot, "ok");
  assert.equal(marksOf(inputs({ localMongo: { enabled: true, connections: [] } as unknown as LocalMongoSettings }), false).data?.dot, "ok");
});
