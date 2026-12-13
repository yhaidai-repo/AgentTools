import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { and, sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { blockConditions, blockOrder, waitsOnYou, waitsOnYouForWork } from "./taskBlockRows";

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

  it("counts an open human task as waiting on you", () => {
    assert.match(orderOf(), /h\.status in \('open', 'in-progress'\) and not .*\) or exists .*\) desc/s);
  });
});

describe("waitsOnYou", () => {
  it("keeps a fact proposal of the execution: it needs your answer, so the execution stays in For you", () => {
    const text = render(waitsOnYou()).sql;
    const own = text.slice(0, text.indexOf(" or exists (select 1 from local_item t"));

    assert.doesNotMatch(own, /fact/);
  });

  it("counts an open person item an open or blocked agent task names, wherever the item lives (FX-236)", () => {
    const text = render(waitsOnYou()).sql;

    assert.match(text, /t\.assignee like 'agent:%' and t\.status in \('open', 'blocked'\) and p\.id in \(select named\.id from jsonb_array_elements_text\(case when jsonb_typeof\(t\.data->'dependsOn'\)/);
    assert.match(text, /hold\.reason like 'Waiting for you: %'/);
    assert.match(text, /p\.assignee = 'human' and p\.status in \('open', 'in-progress'\) and not \("p"\.kind = 'question' and "p"\.data->'fact' is not null\)/);
  });
});

describe("waitsOnYouForWork", () => {
  it("leaves out a fact proposal of the execution, so one with only a fact to confirm comes after the ones with work", () => {
    const text = render(waitsOnYouForWork()).sql;

    assert.match(text, /h\.kind <> 'finding' and h\.status in \('open', 'in-progress'\) and not \("h"\.kind = 'question' and "h"\.data->'fact' is not null\)/);
  });

  it("counts an open person item an agent task names that is no fact proposal", () => {
    assert.match(render(waitsOnYouForWork()).sql, /p\.id in \(select named\.id .* and not \("p"\.kind = 'question' and "p"\.data->'fact' is not null\) and not .*\)\)$/s);
  });
});

// FX-304: the Coordinator approves a worker's hand-off question itself on Auto, so it is not for you (core's coordinatorHandOffSql).
describe("a hand-off the Coordinator decides", () => {
  const handOff = (alias: string) => new RegExp(String.raw`and not \("${alias}"\.kind = 'question' and "${alias}"\.data->'workerHandOff' is not null`);

  it("does not make an execution wait on you, as an item of its own or one a task names", () => {
    const text = render(waitsOnYou()).sql;

    assert.match(text, handOff("h"));
    assert.match(text, handOff("p"));
  });

  it("does not count as work for you either", () => {
    const text = render(waitsOnYouForWork()).sql;

    assert.match(text, handOff("h"));
    assert.match(text, handOff("p"));
  });
});

describe("an execution's items", () => {
  it("counts a finding of one of its tasks as waiting on you, like the items it created", () => {
    const order = orderOf();

    assert.match(order, /h\.flow_execution_id = "flow_execution"\."id"/);
  });
});

describe("blockConditions", () => {
  it("shows one execution, whenever it started", () => {
    const { sql: text, params } = render(and(...blockConditions({ kind: "execution", id: "FX-7", label: "FX-7" }, SINCE)) as SQL);

    assert.doesNotMatch(text, /started_at/);
    assert.ok(params.includes("FX-7"));
  });

  it("lets the period decide, a running execution too", () => {
    const { sql: text } = render(and(...blockConditions(null, SINCE)) as SQL);

    assert.match(text, /"flow_execution"\."started_at" >= \$\d+::timestamptz/);
    assert.doesNotMatch(text, /status/);
  });

  it("keeps an execution that started before the period when it or a task of it changed in it", () => {
    const { sql: text, params } = render(and(...blockConditions(null, SINCE)) as SQL);

    assert.match(text, /or greatest\(.*max\(c\.updated_at\) from local_item c where c\.flow_execution_id = "flow_execution"\."id"\)\) >= \$\d+::timestamptz\)/);
    assert.deepEqual(params, [SINCE.toISOString(), SINCE.toISOString()]);
  });

  it("checks the last change only after the start, so an execution that started in the period skips it", () => {
    const { sql: text } = render(and(...blockConditions(null, SINCE)) as SQL);

    assert.ok(text.indexOf("started_at") < text.indexOf("greatest("));
  });

  it("has no period without a start", () => {
    assert.deepEqual(blockConditions(null, null), []);
  });

  it("ignores the period for one execution", () => {
    const { sql: text, params } = render(and(...blockConditions({ kind: "execution", id: "FX-7", label: "FX-7" }, SINCE)) as SQL);

    assert.doesNotMatch(text, /greatest|updated_at/);
    assert.ok(!params.includes(SINCE.toISOString()));
  });

  it("narrows to one flow's executions beside the period", () => {
    const { sql: text, params } = render(and(...blockConditions({ kind: "flow", id: "FL-3", label: "Plan and build" }, SINCE)) as SQL);

    assert.match(text, /"flow_execution"\."flow_id" = \$\d+/);
    assert.match(text, /started_at/);
    assert.ok(params.includes("FL-3"));
  });
});
