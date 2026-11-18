import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { ENTRY_ORDER, pillCondition, taskEntries } from "./taskEntries";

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

  it("puts what waits on you first, then what runs, then the latest change", () => {
    assert.equal(render(ENTRY_ORDER).sql, "e.waits desc, e.running desc, e.last_change desc, e.id desc");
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
