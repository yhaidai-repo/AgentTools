import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { executionTaskConditions } from "./flows";

describe("executionTaskConditions", () => {
  it("takes the items that carry the executions' ids but not their findings, so an open finding never makes an execution wait for you", () => {
    const query = new PgDialect().sqlToQuery(executionTaskConditions(["FX-001", "FX-002"]));

    assert.match(query.sql, /"local_item"\."flow_execution_id" in \(\$1, \$2\)/);
    assert.match(query.sql, /"local_item"\."kind" <> \$3/);
    assert.deepEqual(query.params, ["FX-001", "FX-002", "finding"]);
  });
});
