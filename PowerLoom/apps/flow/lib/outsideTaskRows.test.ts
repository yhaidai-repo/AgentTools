import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { and, type SQL } from "drizzle-orm";
import { NON_TASK_KINDS } from "@powerloom/core";
import { PgDialect } from "drizzle-orm/pg-core";
import { outsideConditions } from "./outsideTaskRows";

const SINCE = new Date("2026-11-01T00:00:00Z");

function render(since: Date | null) {
  return new PgDialect().sqlToQuery(and(...outsideConditions(since, "work")) as SQL);
}

describe("outsideConditions", () => {
  it("leaves out tasks an execution created and tasks an execution runs for", () => {
    const { sql } = render(SINCE);

    assert.match(sql, /"flow_execution_id" is null/);
    assert.match(sql, /not exists \(select 1 from flow_execution x where x\.item_id = "local_item"\."id" and x\.vault = \$\d+\)/);
  });

  it("lists only the tasks the user created: agents' tasks outside a flow show in Management only", () => {
    assert.match(render(SINCE).sql, /"data"->>'createdBy' = 'user'/);
  });

  it("lists only tasks: no question, finding, human task or result", () => {
    const { params } = render(SINCE);

    for (const kind of NON_TASK_KINDS) {
      assert.ok(params.includes(kind), kind);
    }

    assert.ok(!params.includes("research"));
  });

  it("keeps to the vault and leaves out results and deleted tasks, as Management lists them", () => {
    const { sql, params } = render(SINCE);

    assert.match(sql, /"vault" = \$\d+/);
    assert.match(sql, /"kind" not in/);
    assert.match(sql, /"status" <> \$\d+/);
    assert.ok(params.includes("research-result") && params.includes("deleted"));
  });

  it("limits the period on the last change: a task created long ago and changed in it is listed", () => {
    const { sql } = render(SINCE);

    assert.match(sql, /"updated_at" >= \$\d+/);
    assert.doesNotMatch(sql, /created_at/);
  });

  it("has no period without a start", () => {
    assert.doesNotMatch(render(null).sql, /updated_at|created_at/);
  });
});
