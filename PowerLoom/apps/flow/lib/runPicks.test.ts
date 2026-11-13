import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runPicks } from "./runPicks";
import type { RunTargets, TaskTarget } from "./targets";

function task(n: number, title = `Task ${n}`, pbiId: number | null = null): TaskTarget {
  return { itemId: `GT-${n}`, title, kind: "research", status: "open", pbiId };
}

function targets(tasks: TaskTarget[]): RunTargets {
  return { tasks };
}

describe("runPicks", () => {
  it("keeps five rows at most", () => {
    const picks = runPicks(targets([task(1), task(2), task(3), task(4), task(5), task(6)]), "");

    assert.deepEqual(picks.map((pick) => pick.id), ["GT-1", "GT-2", "GT-3", "GT-4", "GT-5"]);
  });

  it("matches the search on id, title, kind and the task's PBI, ignoring case", () => {
    const picks = runPicks(targets([task(1, "Export orders"), task(2, "Fix login"), task(3, "Export invoices")]), "  EXPORT ");

    assert.deepEqual(picks.map((pick) => pick.id), ["GT-1", "GT-3"]);
    assert.deepEqual(runPicks(targets([task(1), task(2, "Fix login", 7)]), "pbi-7").map((pick) => pick.id), ["GT-2"]);
  });

  it("carries the task target each row runs for, never a PBI", () => {
    const [taskRow] = runPicks(targets([task(1, "Task 1", 7)]), "");

    assert.deepEqual(taskRow, { id: "GT-1", title: "Task 1", kind: "research", target: { kind: "task", itemId: "GT-1" } });
  });
});
