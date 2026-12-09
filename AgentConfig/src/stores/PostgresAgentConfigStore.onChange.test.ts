import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it, mock } from "node:test";
import type { Pool } from "pg";
import type { ConfigChange } from "../models/ConfigChange";
import { PostgresAgentConfigStore } from "./PostgresAgentConfigStore";

class FakeClient extends EventEmitter {
  queries: string[] = [];
  released = 0;
  failUnlisten = false;

  async query(sql: string): Promise<void> {
    this.queries.push(sql);

    if (this.failUnlisten && sql.startsWith("UNLISTEN")) {
      throw new Error("connection lost");
    }
  }

  release(): void {
    this.released++;
  }
}

function storeWith(client: FakeClient): PostgresAgentConfigStore {
  return new PostgresAgentConfigStore({ connect: async () => client } as unknown as Pool);
}

describe("PostgresAgentConfigStore.onChange", () => {
  it("skips a payload that is not JSON and keeps delivering", async (t) => {
    const log = mock.method(console, "error", () => {});
    t.after(() => log.mock.restore());

    const client = new FakeClient();
    const changes: ConfigChange[] = [];

    await storeWith(client).onChange((change) => changes.push(change));

    client.emit("notification", { payload: "not json" });
    client.emit("notification", { payload: JSON.stringify({ kind: "global", id: null }) });

    assert.deepEqual(changes, [{ kind: "global", id: null }]);
    assert.equal(log.mock.callCount(), 1);
  });

  it("logs a connection error instead of crashing", async (t) => {
    const log = mock.method(console, "error", () => {});
    t.after(() => log.mock.restore());

    const client = new FakeClient();

    await storeWith(client).onChange(() => {});

    client.emit("error", new Error("terminated"));

    assert.equal(log.mock.callCount(), 1);
  });

  it("releases the client when UNLISTEN fails", async () => {
    const client = new FakeClient();
    const close = await storeWith(client).onChange(() => {});

    client.failUnlisten = true;

    await assert.rejects(close(), /connection lost/);
    assert.equal(client.released, 1);
  });
});
