import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { loadRunTaskKeys } from "./runTaskKeys";

const dialect = new PgDialect();

function capturing(conditions: SQL[]): PowerLoomDb {
  const chain = { from: () => chain, where: async (condition: SQL) => (conditions.push(condition), []) };

  return { select: () => chain } as unknown as PowerLoomDb;
}

describe("the tasks of the runs ticked for Re-run selected", () => {
  it("are read only from the vault the page shows", async () => {
    const conditions: SQL[] = [];

    await loadRunTaskKeys(capturing(conditions), ["Q-1-001", "Q-2-001"], "work");

    const { sql, params } = dialect.sqlToQuery(conditions[0]);

    assert.match(sql, /"vault" = \$\d+/);
    assert.deepEqual(params, ["Q-1-001", "Q-2-001", "work"]);
  });
});
