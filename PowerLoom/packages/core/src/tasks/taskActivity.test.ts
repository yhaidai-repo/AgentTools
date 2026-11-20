import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { lastRunAt } from "./taskActivity";

describe("lastRunAt", () => {
  it("reads the newest start or end of the row's own runs in the row's query", () => {
    const { sql } = new PgDialect().sqlToQuery(lastRunAt());

    assert.match(sql, /max\(greatest\(r\.started_at, r\.ended_at\)\) FROM agent_run r WHERE r\.item_id = "local_item"\."id"/);
  });
});
