import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { loadToolCallCounts } from "./toolCalls";

describe("loadToolCallCounts", () => {
  let having: unknown;
  const builder = { select: () => builder, from: () => builder, where: () => builder, groupBy: () => builder, having: (condition: unknown) => { having = condition; return Promise.resolve([]); } };
  const db = builder as unknown as PowerLoomDb;

  it("keeps only the tools with a call that is not a failed 'No such tool available'", async () => {
    await loadToolCallCounts(db, "demo", new Date("2026-11-01T00:00:00Z"), "all");

    const { sql: text, params } = new PgDialect().sqlToQuery(having as SQL);

    assert.match(text, /count\(\*\) FILTER \(WHERE NOT \("data_access"\."outcome" = 'failed' AND "data_access"\."reason" LIKE \$1\)\) > 0/);
    assert.deepEqual(params, ["%No such tool available%"]);
  });
});
