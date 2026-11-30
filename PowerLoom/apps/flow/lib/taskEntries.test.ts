import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { ENTRY_ORDER, containing, entryOrder, pillCondition, taskEntries } from "./taskEntries";

const SINCE = new Date("2026-11-01T00:00:00Z");

function render(query: SQL): { sql: string; params: unknown[] } {
  return new PgDialect().sqlToQuery(query);
}

describe("taskEntries", () => {
  it("lists the executions and the tasks no flow touched, in one query", () => {
    const { sql } = render(taskEntries(null, SINCE, "work"));

    assert.match(sql, /select 'execution' as kind, .* union all select 'task' as kind,/s);
  });

  it("lists only executions under a scope", () => {
    const { sql } = render(taskEntries({ kind: "flow", id: "FL-1", label: "F" }, SINCE, "work"));

    assert.doesNotMatch(sql, /union all/);
  });

  it("counts a closed task as done unless it was cancelled, deleted, dismissed or superseded", () => {
    const { params } = render(taskEntries(null, SINCE, "work"));

    for (const status of ["open", "in-progress", "cancelled", "dismissed", "superseded", "deleted"]) {
      assert.ok(params.includes(status), status);
    }
  });

  it("keeps every entry under All and the matching ones under another pill", () => {
    assert.equal(render(pillCondition("all")).sql, "true");
    assert.equal(render(pillCondition("you")).sql, "e.waits");
    assert.equal(render(pillCondition("done")).sql, "e.is_done");
    assert.equal(render(pillCondition("cancelled")).sql, "e.is_cancelled");
  });

  it("orders newest change first, with no group ahead of it", () => {
    assert.equal(render(ENTRY_ORDER).sql, "e.last_change desc, e.id desc");
  });
});

describe("the For you list", () => {
  it("puts executions with open work before those with only an open finding, the latest change first in each", () => {
    assert.equal(render(entryOrder("you")).sql, "e.waits_for_work desc, e.last_change desc, e.id desc");
    assert.equal(render(entryOrder("all")).sql, "e.last_change desc, e.id desc");
  });

  it("reads open work as an open human item that is not a finding, in the same query as the count", () => {
    const { sql } = render(taskEntries(null, SINCE, "work"));

    assert.match(sql, /h\.assignee = 'human' and h\.kind <> 'finding' and h\.status in \('open', 'in-progress'\)\) as waits_for_work/);
    assert.equal(render(pillCondition("you")).sql, "e.waits");
  });
});

describe("what the count and the page both read", () => {
  it("counts only rows the page draws: no result item and no deleted human task", () => {
    const { sql, params } = render(taskEntries(null, SINCE, "work"));

    assert.match(sql, /t\.kind not in \(.*\) and not \(t\.assignee = 'human' and t\.status = 'deleted'\)/);

    for (const kind of ["research-result", "test-report", "demonstration-result"]) {
      assert.ok(params.includes(kind), kind);
    }
  });

  it("applies the same rule to the done and the cancelled pill", () => {
    const { sql } = render(taskEntries({ kind: "flow", id: "FL-1", label: "F" }, SINCE, "work"));

    assert.equal(sql.match(/and not \(t\.assignee = 'human' and t\.status = 'deleted'\)/g)?.length, 2);
  });
});

describe("the search", () => {
  it("adds nothing without one", () => {
    assert.doesNotMatch(render(taskEntries(null, SINCE, "work")).sql, /ilike/);
  });

  it("filters the executions and the tasks no flow touched inside the entries query, so the counts and the rows agree", () => {
    const { sql, params } = render(taskEntries(null, SINCE, "work", "invoice"));

    assert.equal(sql.match(/ilike/g)?.length, 8);
    assert.ok(params.includes("%invoice%"));
  });

  it("searches an execution by id, flow name, target title and its tasks' id and title", () => {
    const { sql } = render(taskEntries({ kind: "flow", id: "FL-1", label: "F" }, SINCE, "work", "x"));

    assert.match(sql, /"flow_execution"\."id" ilike/);
    assert.match(sql, /f\.name ilike/);
    assert.match(sql, /m\.title ilike/);
    assert.match(sql, /p\.title ilike/);
    assert.match(sql, /t\.id ilike .* or t\.title ilike/);
    assert.doesNotMatch(sql, /union all/);
  });

  it("searches a task no flow touched by title and id", () => {
    assert.match(render(taskEntries(null, SINCE, "work", "x")).sql, /"local_item"\."id" ilike .* or "local_item"\."title" ilike/);
  });

  it("finds a % or _ in the text literally", () => {
    assert.equal(containing("50%_off\\"), "%50\\%\\_off\\\\%");
  });
});
