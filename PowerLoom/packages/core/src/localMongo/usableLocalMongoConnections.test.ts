import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AzureResourceSettings } from "../models/AzureResourceSettings";
import type { LocalMongoConnectionSettings } from "../models/LocalMongoConnectionSettings";
import type { ReadAzureSettings } from "../models/ReadAzureSettings";
import { usableLocalMongoConnections } from "./usableLocalMongoConnections";

const local = (name: string, enabled = true): LocalMongoConnectionSettings => ({ name, server: "powerloom-mongo-shop-main:27017", database: "app", connectionString: "mongodb://x", enabled });
const resource = (name: string, target: string, kind: AzureResourceSettings["kind"] = "mongo"): AzureResourceSettings => ({ name, kind, target, secret: "", display: target, enabled: true });
const azure = (...resources: AzureResourceSettings[]): ReadAzureSettings => ({ enabledKinds: { mongo: true }, resources, subscription: "" });

describe("usableLocalMongoConnections", () => {
  it("is empty while the vault's switch is off", () => {
    assert.deepEqual(usableLocalMongoConnections(azure(), { enabled: false, connections: [local("dev")] }), []);
  });

  it("keeps the enabled connections only", () => {
    const usable = usableLocalMongoConnections(azure(), { enabled: true, connections: [local("dev"), local("old", false)] });

    assert.deepEqual(usable.map((connection) => connection.name), ["dev"]);
  });

  it("drops a name that a Read Azure Mongo account uses, by its name or by its target, whatever the case", () => {
    const read = azure(resource("Orders", "orders-prod"), resource("verifications", "ver-db"));
    const usable = usableLocalMongoConnections(read, { enabled: true, connections: [local("orders"), local("ver-db"), local("fresh")] });

    assert.deepEqual(usable.map((connection) => connection.name), ["fresh"]);
  });

  it("is not clashed with by a Cosmos or Service Bus resource of the same name", () => {
    const usable = usableLocalMongoConnections(azure(resource("dev", "dev", "cosmos"), resource("bus", "bus", "serviceBus")), { enabled: true, connections: [local("dev"), local("bus")] });

    assert.deepEqual(usable.map((connection) => connection.name), ["dev", "bus"]);
  });
});
