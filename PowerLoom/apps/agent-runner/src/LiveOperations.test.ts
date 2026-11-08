import assert from "node:assert/strict";
import { mock, describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { LiveOperations } from "./LiveOperations";

// The config table as one key → value map; `broken` makes every read fail.
function dbOf(store: Map<string, unknown>, broken = { value: false }): PowerLoomDb {
  const rows = async () => {
    if (broken.value) {
      throw new Error("database is down");
    }

    return [...store.entries()].map(([key, value]) => ({ key, value }));
  };

  return { select: () => ({ from: () => ({ where: rows }) }) } as unknown as PowerLoomDb;
}

describe("LiveOperations", () => {
  it("answers the saved value at every read, so a change counts without a restart", async () => {
    const store = new Map<string, unknown>();
    const operations = new LiveOperations(dbOf(store), { RUNNER_MAX_PARALLEL_RUNS: "1" });

    assert.equal(await operations.maxParallelRuns(), 1);

    store.set("operations", { maxParallelRuns: 3 });
    assert.equal(await operations.maxParallelRuns(), 3);

    store.set("operations", { maxParallelRuns: null });
    assert.equal(await operations.maxParallelRuns(), 1);
  });

  it("starts from the .env defaults and keeps the last value read while the database can't be read", async () => {
    mock.method(console, "error", () => {});
    const broken = { value: true };
    const store = new Map<string, unknown>([["operations", { toolCallRetentionDays: 14 }]]);
    const operations = new LiveOperations(dbOf(store, broken), { TOOL_CALL_RETENTION_DAYS: "60" });

    assert.equal((await operations.current()).toolCallRetentionDays, 60);

    broken.value = false;
    assert.equal((await operations.current()).toolCallRetentionDays, 14);

    broken.value = true;
    assert.equal((await operations.current()).toolCallRetentionDays, 14);
  });
});
