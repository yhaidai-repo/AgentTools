import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb, taskEstimate } from "@powerloom/db";
import { latestTaskEstimate } from "./taskEstimates";

type Row = typeof taskEstimate.$inferSelect;

const row = { id: 2, taskId: "RT-001", runId: 41, agent: "better-refinement", humanHours: "8", agentHours: "2", complexity: null, confidence: null, basis: "A header is needed too", createdAt: new Date() } as Row;

function dbReturning(rows: Row[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }) } as unknown as PowerLoomDb;
}

describe("latestTaskEstimate", () => {
  it("gives the newest estimate recorded on the task", async () => {
    assert.equal(await latestTaskEstimate(dbReturning([row]), "RT-001"), row);
  });

  it("gives null for a task nobody estimated", async () => {
    assert.equal(await latestTaskEstimate(dbReturning([]), "RT-001"), null);
  });
});
