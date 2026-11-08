import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { and, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { RunListFilter } from "../models/RunListFilter";
import { runConditions } from "./runList";

const FROM = new Date("2026-01-01T00:00:00Z");
const EVERY_RUN: RunListFilter = { agent: "", range: "all", outcome: "" };

function queryOf(filter: RunListFilter): { sql: string; params: unknown[] } {
  return new PgDialect().sqlToQuery(and(...runConditions(filter, FROM)) as SQL);
}

describe("runConditions", () => {
  it("does not look at flows for the web Runs tab's filter", () => {
    const { sql } = queryOf({ ...EVERY_RUN, agent: "planning", outcome: "failed" });

    assert.doesNotMatch(sql, /flowExecutionId|flow_execution/);
  });

  it("keeps only the runs of tasks that belong to an execution", () => {
    const { sql } = queryOf({ ...EVERY_RUN, flowRunsOnly: true });

    assert.match(sql, /"local_item"\."data"->>'flowExecutionId' is not null/);
  });

  it("narrows to one execution by the id its tasks carry", () => {
    const { sql, params } = queryOf({ ...EVERY_RUN, executionId: "FX-7" });

    assert.match(sql, /"local_item"\."data"->>'flowExecutionId' = \$\d+/);
    assert.ok(params.includes("FX-7"));
  });

  it("narrows to one flow through its executions, in the same query", () => {
    const { sql, params } = queryOf({ ...EVERY_RUN, flowId: "FL-3" });

    assert.match(sql, /exists \(select 1 from "flow_execution" where "flow_execution"\."id" = "local_item"\."data"->>'flowExecutionId' and "flow_execution"\."flow_id" = \$\d+\)/);
    assert.ok(params.includes("FL-3"));
  });
});
