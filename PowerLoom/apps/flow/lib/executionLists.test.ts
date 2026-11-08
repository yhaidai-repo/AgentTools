import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowExecutionRow } from "@/models/FlowExecutionRow";
import { executionListsOf, latestExecutionId } from "./executionLists";

const rows: FlowExecutionRow[] = [
  {
    flowId: "F-2",
    flowName: "Review",
    executions: [
      { id: "FX-9", status: "running", startedAt: "2026-11-08T10:15:00.123456+00:00" },
      { id: "FX-4", status: "done", startedAt: "2026-11-07T08:00:00+02:00" },
    ],
  },
  { flowId: "F-1", flowName: "Refine", executions: [{ id: "FX-7", status: "failed", startedAt: "2026-11-08T09:00:00+00:00" }] },
];

describe("executionListsOf", () => {
  it("keeps the query's order: the flows by latest start, each flow's executions newest first", () => {
    const lists = executionListsOf(rows);

    assert.deepEqual(lists.map((list) => [list.flowId, list.flowName, list.executions.map((entry) => entry.id)]), [["F-2", "Review", ["FX-9", "FX-4"]], ["F-1", "Refine", ["FX-7"]]]);
  });

  it("turns Postgres' JSON times into ISO strings in UTC, keeping the statuses", () => {
    const [review] = executionListsOf(rows);

    assert.deepEqual(review.executions, [
      { id: "FX-9", status: "running", startedAt: "2026-11-08T10:15:00.123Z" },
      { id: "FX-4", status: "done", startedAt: "2026-11-07T06:00:00.000Z" },
    ]);
  });

  it("has no frame for a vault without executions", () => {
    assert.deepEqual(executionListsOf([]), []);
  });
});

describe("latestExecutionId", () => {
  it("is the flow's newest execution, the one its frame opens on", () => {
    assert.equal(latestExecutionId(executionListsOf(rows)[0]), "FX-9");
  });
});
