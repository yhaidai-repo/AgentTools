import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { and, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { taskListConditions } from "./taskList";

const SINCE = new Date("2026-01-01T00:00:00Z");
const EVERY_TASK = { pbi: "", range: "all" };

function queryOf(filter: Parameters<typeof taskListConditions>[0]): { sql: string; params: unknown[] } {
  return new PgDialect().sqlToQuery(and(...taskListConditions(filter, SINCE)) as SQL);
}

describe("taskListConditions", () => {
  it("does not look at flows for the web Tasks page's filter", () => {
    const { sql } = queryOf({ ...EVERY_TASK, pbi: "none" });

    assert.doesNotMatch(sql, /flowExecutionId|flow_execution/);
  });

  it("keeps only the tasks that belong to an execution", () => {
    const { sql } = queryOf({ ...EVERY_TASK, flowRunsOnly: true });

    assert.match(sql, /"local_item"\."flow_execution_id" is not null/);
  });

  it("narrows to one execution by the id its tasks carry", () => {
    const { sql, params } = queryOf({ ...EVERY_TASK, executionId: "FX-7" });

    assert.match(sql, /"local_item"\."flow_execution_id" = \$\d+/);
    assert.ok(params.includes("FX-7"));
  });

  it("lists an execution's tasks whenever they were created: a flow run claims a task that is older than the run", () => {
    const { sql } = queryOf({ ...EVERY_TASK, executionId: "FX-7" });

    assert.doesNotMatch(sql, /"created_at"/);
  });

  it("keeps the period for a flow and for every flow task", () => {
    assert.match(queryOf({ ...EVERY_TASK, flowId: "FL-3" }).sql, /"local_item"\."updated_at" >= \$\d+/);
    assert.match(queryOf({ ...EVERY_TASK, flowRunsOnly: true }).sql, /"local_item"\."updated_at" >= \$\d+/);
  });

  it("filters the period on the last change, not the creation: a task created long ago and changed in it passes", () => {
    const { sql } = queryOf(EVERY_TASK);

    assert.match(sql, /"local_item"\."updated_at" >= \$\d+/);
    assert.doesNotMatch(sql, /"created_at"/);
  });

  it("narrows to one flow through its executions, in the same query", () => {
    const { sql, params } = queryOf({ ...EVERY_TASK, flowId: "FL-3" });

    assert.match(sql, /exists \(select 1 from "flow_execution" where "flow_execution"\."id" = "local_item"\."flow_execution_id" and "flow_execution"\."flow_id" = \$\d+\)/);
    assert.ok(params.includes("FL-3"));
  });

  it("keeps the PBI choice beside the flow scope", () => {
    const { sql } = queryOf({ ...EVERY_TASK, pbi: "none", flowId: "FL-3" });

    assert.match(sql, /"local_item"\."pbi_id" is null/);
    assert.match(sql, /flow_execution/);
  });

  it("filters the kind and the status bucket in the query when asked, and leaves both to the page otherwise", () => {
    assert.doesNotMatch(queryOf(EVERY_TASK).sql, /"kind" = |jsonb_array_length/);

    const { sql, params } = queryOf({ ...EVERY_TASK, kind: "planning", status: "held" });

    assert.match(sql, /"local_item"\."kind" = \$\d+/);
    assert.ok(params.includes("planning"));
    assert.match(sql, /jsonb_array_length/);
    assert.doesNotMatch(queryOf({ ...EVERY_TASK, kind: "", status: "all" }).sql, /"kind" = |jsonb_array_length/);
  });

  it("searches the id and the title in the query, with the text held as a pattern", () => {
    const { sql, params } = queryOf({ ...EVERY_TASK, q: "39657-018" });

    assert.match(sql, /"local_item"\."id" ilike \$\d+ or "local_item"\."title" ilike \$\d+/);
    assert.ok(params.includes("%39657-018%"));
  });

  it("leaves the search out of the query when there is none", () => {
    assert.doesNotMatch(queryOf({ ...EVERY_TASK, q: "" }).sql, /ilike/);
  });
});
