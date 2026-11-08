import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LocalSqlSettings } from "../models/LocalSqlSettings";
import type { ReadSqlSettings } from "../models/ReadSqlSettings";
import type { SqlConnectionSettings } from "../models/SqlConnectionSettings";
import { usableLocalConnections } from "./usableLocalConnections";

const connection = (name: string, enabled = true): SqlConnectionSettings => ({ name, server: "localhost", database: "Pos", connectionString: "Server=localhost;Database=Pos", enabled });
const read = (...names: string[]): ReadSqlSettings => ({ enabled: true, connections: names.map((name) => connection(name)) });

describe("usableLocalConnections", () => {
  it("gives the enabled connections while the vault's switch is on", () => {
    const local: LocalSqlSettings = { enabled: true, connections: [connection("pos-local"), connection("off", false)] };

    assert.deepEqual(usableLocalConnections(read(), local).map((entry) => entry.name), ["pos-local"]);
  });

  it("gives nothing while the vault's switch is off", () => {
    const local: LocalSqlSettings = { enabled: false, connections: [connection("pos-local")] };

    assert.deepEqual(usableLocalConnections(read(), local), []);
  });

  it("drops a name Read SQL uses too, in any case, so a call can't mean either server", () => {
    const local: LocalSqlSettings = { enabled: true, connections: [connection("pos-dev"), connection("Pos-Local")] };

    assert.deepEqual(usableLocalConnections(read("POS-DEV"), local).map((entry) => entry.name), ["Pos-Local"]);
  });
});
