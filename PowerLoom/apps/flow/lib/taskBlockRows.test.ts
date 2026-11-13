import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { and, sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { blockConditions, blockOrder } from "./taskBlockRows";

const SINCE = new Date("2026-11-01T00:00:00Z");

function render(query: SQL): { sql: string; params: unknown[] } {
  return new PgDialect().sqlToQuery(query);
}

function orderOf(): string {
  return render(sql.join(blockOrder(), sql`, `)).sql;
}

describe("blockOrder", () => {
  it("puts the executions that wait on you first, then the running ones, then the latest change", () => {
    const order = orderOf();
    const waits = order.indexOf("h.assignee = 'human'");
    const running = order.indexOf(`"flow_execution"."status" = 'running'`);
    const latest = order.indexOf("greatest(");

    assert.ok(waits >= 0 && waits < running && running < latest, order);
  });

  it("counts only an open human task as waiting on you", () => {
    assert.match(orderOf(), /h\.status in \('open', 'in-progress'\)\) desc/);
  });
});

describe("an execution's items", () => {
  it("counts a finding of one of its tasks as waiting on you, like the items it created", () => {
    const order = orderOf();

    assert.match(order, /h\.data->>'flowExecutionId' = "flow_execution"\."id" or \(h\.kind = 'finding' and exists \(select 1 from local_item p where p\.id = h\.parent_id/);
  });
});

describe("blockConditions", () => {
  it("shows one execution, whenever it started", () => {
    const { sql: text, params } = render(and(...blockConditions({ kind: "execution", id: "FX-7", label: "FX-7" }, SINCE)) as SQL);

    assert.doesNotMatch(text, /started_at/);
    assert.ok(params.includes("FX-7"));
  });

  it("keeps a running execution in the list whatever the period", () => {
    const { sql: text } = render(and(...blockConditions(null, SINCE)) as SQL);

    assert.match(text, /"flow_execution"\."started_at" >= \$\d+ or "flow_execution"\."status" = \$\d+/);
  });

  it("narrows to one flow's executions beside the period", () => {
    const { sql: text, params } = render(and(...blockConditions({ kind: "flow", id: "FL-3", label: "Plan and build" }, SINCE)) as SQL);

    assert.match(text, /"flow_execution"\."flow_id" = \$\d+/);
    assert.match(text, /started_at/);
    assert.ok(params.includes("FL-3"));
  });
});
