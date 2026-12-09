import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { rerunSelectedRuns } from "./rerunSelectedRuns";

const dialect = new PgDialect();

describe("Continue selected on the runs list", () => {
  it("reopens only the tasks of the vault the page shows", async () => {
    const conditions: SQL[] = [];
    const chain = { from: () => chain, where: async (condition: SQL) => (conditions.push(condition), [{ id: "Q-1-001", pbiId: 1 }]) };
    const db = { select: () => chain } as unknown as PowerLoomDb;
    const reopened: string[] = [];
    const form = new FormData();

    form.append("taskId", "Q-1-001");
    form.append("taskId", "Q-9-001");

    const result = await rerunSelectedRuns(db, form, "work", async (_adoId, itemId) => (reopened.push(itemId), { ok: true, value: undefined }));

    assert.deepEqual(dialect.sqlToQuery(conditions[0]).params, ["Q-1-001", "Q-9-001", "work"]);
    assert.deepEqual(reopened, ["Q-1-001"]);
    assert.equal(result.ok, true);
  });
});
