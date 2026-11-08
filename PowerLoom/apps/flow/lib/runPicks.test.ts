import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runPicks } from "./runPicks";
import type { PbiTarget, RunTargets, TaskTarget } from "./targets";

function task(n: number, title = `Task ${n}`): TaskTarget {
  return { itemId: `GT-${n}`, title, kind: "research", status: "open", pbiId: null };
}

function pbi(n: number, title = `PBI ${n}`): PbiTarget {
  return { pbiId: n, title, status: "New", type: "Bug" };
}

function targets(tasks: TaskTarget[], pbis: PbiTarget[], adoActive = true): RunTargets {
  return { tasks, pbis, adoActive };
}

describe("runPicks", () => {
  it("keeps five rows at most, the tasks before the PBIs", () => {
    const picks = runPicks(targets([task(1), task(2), task(3), task(4)], [pbi(7), pbi(8)]), "");

    assert.deepEqual(picks.map((pick) => pick.id), ["GT-1", "GT-2", "GT-3", "GT-4", "PBI-7"]);
  });

  it("matches the search on id, title and kind, ignoring case", () => {
    const picks = runPicks(targets([task(1, "Export orders"), task(2, "Fix login")], [pbi(7, "Export invoices")]), "  EXPORT ");

    assert.deepEqual(picks.map((pick) => pick.id), ["GT-1", "PBI-7"]);
    assert.deepEqual(runPicks(targets([task(1)], [pbi(7)]), "pbi-7").map((pick) => pick.id), ["PBI-7"]);
  });

  it("leaves the PBIs out without active Azure DevOps", () => {
    assert.deepEqual(runPicks(targets([task(1)], [pbi(7)], false), "").map((pick) => pick.id), ["GT-1"]);
  });

  it("carries the target each row runs for", () => {
    const [taskRow, pbiRow] = runPicks(targets([task(1)], [pbi(7)]), "");

    assert.deepEqual(taskRow, { id: "GT-1", title: "Task 1", kind: "research", target: { kind: "task", itemId: "GT-1" } });
    assert.deepEqual(pbiRow, { id: "PBI-7", title: "PBI 7", kind: "Bug", target: { kind: "pbi", pbiId: 7 } });
  });
});
