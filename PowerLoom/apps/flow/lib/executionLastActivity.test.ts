import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { lastActivityAt } from "./executionLastActivity";

describe("lastActivityAt", () => {
  it("is one correlated subquery over the execution's tasks' runs, only for a running execution", () => {
    const { sql } = new PgDialect().sqlToQuery(lastActivityAt());

    assert.match(sql, /case when "flow_execution"\."status" = 'running' then greatest\("flow_execution"\."started_at", \(select max\(greatest\(r\.started_at, r\.ended_at\)\) from agent_run r join local_item t on t\.id = r\.item_id where t\.flow_execution_id = "flow_execution"\."id"\)\) end/);
  });
});
