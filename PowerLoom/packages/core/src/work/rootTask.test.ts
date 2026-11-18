import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { flowExecution, localItem, type PowerLoomDb } from "@powerloom/db";
import { rootTask } from "./rootTask";

type ItemRow = typeof localItem.$inferSelect;

const item = (id: string, data: unknown = {}, flowExecutionId: string | null = null) => ({ id, data, flowExecutionId, vault: "personal" }) as unknown as ItemRow;

// Answers each table's select with its rows and keeps the where of every one, so a test can read the query.
function dbWith(rows: { executions?: { itemId: string | null }[]; items?: ItemRow[] }) {
  const queried: { table: unknown; where: unknown }[] = [];
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: async (where: unknown) => {
          queried.push({ table, where });

          return table === flowExecution ? rows.executions ?? [] : rows.items ?? [];
        },
      }),
    }),
  } as unknown as PowerLoomDb;

  return { db, queried };
}

describe("rootTask", () => {
  it("is the execution's target for a task in a flow, so every node of the flow shares one root", async () => {
    const implement = item("XT-004", { flowNodeId: "implement" }, "FX-001");
    const target = item("TT-001");
    const { db, queried } = dbWith({ executions: [{ itemId: "TT-001" }], items: [target] });

    assert.equal(await rootTask(db, implement), target);
    assert.deepEqual(queried.map((entry) => entry.table), [flowExecution, localItem]);
  });

  it("is the task itself when the execution's target is that task, without reading it again", async () => {
    const target = item("TT-001", { flowNodeId: "planning" }, "FX-001");
    const { db, queried } = dbWith({ executions: [{ itemId: "TT-001" }] });

    assert.equal(await rootTask(db, target), target);
    assert.deepEqual(queried.map((entry) => entry.table), [flowExecution]);
  });

  it("is the top of the task's parents outside a flow, found in one query", async () => {
    const top = item("TT-001");
    const { db, queried } = dbWith({ items: [top] });

    assert.equal(await rootTask(db, item("XT-004")), top);
    assert.equal(queried.length, 1);

    const { sql, params } = new PgDialect().sqlToQuery(queried[0].where as Parameters<PgDialect["sqlToQuery"]>[0]);

    assert.match(sql, /with recursive chain/);
    assert.match(sql, /from local_item parent join chain on parent\.id = chain\.parent_id where chain\.depth < 50/);
    assert.deepEqual(params, ["XT-004", "XT-004"]);
  });

  it("falls back to the top of the parents when the execution has no target item", async () => {
    const top = item("TT-001");
    const { db } = dbWith({ executions: [{ itemId: null }], items: [top] });

    assert.equal(await rootTask(db, item("XT-004", { flowNodeId: "implement" }, "FX-001")), top);
  });

  it("stays the task itself when nothing is above it", async () => {
    const alone = item("TT-001");
    const { db } = dbWith({ items: [] });

    assert.equal(await rootTask(db, alone), alone);
  });
});
