import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localItem, runResult, type PowerLoomDb, type workItem } from "@powerloom/db";
import { loadRelated } from "./relatedBlock";

type WorkItemRow = typeof workItem.$inferSelect;

const RESULTS = [
  { id: 3, runId: 812, taskId: "PT-7-001", agent: "planning", status: "complete", body: "# Plan written\n\nTwo plans." },
  { id: 4, runId: null, taskId: null, agent: "better-research", status: "partial", body: "Found one option." },
];

const ITEMS = [
  { id: "DT-7-002", kind: "implementation", status: "open", title: "Build it" },
  { id: "F-12", kind: "finding", status: "open", title: "A gap" },
  { id: "AT-7-003", kind: "human", status: "open", title: "Approve it" },
  { id: "RR-7-001", kind: "research-result", status: "done", title: "Options" },
];

// Answers any query chain, however it is built, with the rows given for its table; any other table has none.
function dbWith(rows: Map<unknown, unknown[]>): PowerLoomDb {
  const chain = (table: unknown): unknown => new Proxy({}, {
    get: (_target, property) => (property === "then" ? (resolve: (value: unknown[]) => void) => resolve(rows.get(table) ?? []) : (next: unknown) => chain(property === "from" ? next : table)),
  });

  return { select: () => chain(null) } as unknown as PowerLoomDb;
}

describe("loadRelated", () => {
  it("lists a result by its run and a task by TASK-<id>; a result without a run, findings, human tasks and results keep their ids", async () => {
    const db = dbWith(new Map<unknown, unknown[]>([[runResult, RESULTS], [localItem, ITEMS]]));

    const references = await loadRelated(db, { adoId: 7, parentId: null } as WorkItemRow);

    assert.deepEqual(references.map((entry) => [entry.ref, entry.title]), [
      ["RUN-812", "Plan written"],
      ["RESULT-4", "Found one option."],
      ["TASK-DT-7-002", "Build it"],
      ["F-12", "A gap"],
      ["AT-7-003", "Approve it"],
      ["RR-7-001", "Options"],
    ]);
  });
});
