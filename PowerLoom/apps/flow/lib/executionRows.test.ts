import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { executionRowOrder } from "./executionRows";
import { executionsUrl } from "./executionsUrl";

function orderText(waitingIds: string[]): { text: string; params: unknown[] } {
  const { sql: text, params } = new PgDialect().sqlToQuery(sql.join(executionRowOrder(waitingIds), sql`, `));

  return { text, params };
}

describe("executionRowOrder", () => {
  it("puts the executions whose pill says waits for you first, then the running ones, then the rest", () => {
    const { text, params } = orderText(["FX-1", "FX-2"]);

    assert.match(text, /case when "flow_execution"\."id" in \(\$1, \$2\) then 0 when "flow_execution"\."status" = 'running' then 1 else 2 end\) asc/);
    assert.deepEqual(params, ["FX-1", "FX-2"]);
  });

  it("puts none first when nothing waits", () => {
    assert.match(orderText([]).text, /case when false then 0 when/);
  });

  it("orders each place by the latest start, then the id", () => {
    assert.match(orderText([]).text, /asc, "flow_execution"\."started_at" desc, "flow_execution"\."id" desc$/);
  });
});

describe("executionsUrl", () => {
  it("keeps the page size and leaves the first page out", () => {
    assert.equal(executionsUrl(1, 25), "/executions?size=25");
    assert.equal(executionsUrl(3, 50), "/executions?page=3&size=50");
  });
});
