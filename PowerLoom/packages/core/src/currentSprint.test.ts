import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { readCurrentSprintDates } from "./currentSprint";

// The config table holding at most one value: what readValue reaches.
function fakeConfigDb(...values: unknown[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: async () => values.map((value) => ({ value })) }) }) } as unknown as PowerLoomDb;
}

describe("readCurrentSprintDates", () => {
  it("returns the dates the sync stored", async () => {
    const stored = { path: "proj\\Sprint 7", start: "2026-11-16", finish: "2026-11-27" };

    assert.deepEqual(await readCurrentSprintDates(fakeConfigDb(stored), "docs"), stored);
  });

  it("keeps the dates ADO does not have as null", async () => {
    const stored = { path: "proj\\Sprint 7", start: null, finish: null };

    assert.deepEqual(await readCurrentSprintDates(fakeConfigDb(stored), "docs"), stored);
  });

  it("is null before a sync stored them", async () => {
    assert.equal(await readCurrentSprintDates(fakeConfigDb(), "docs"), null);
  });

  it("is null for a value of another shape", async () => {
    assert.equal(await readCurrentSprintDates(fakeConfigDb("proj\\Sprint 7"), "docs"), null);
  });
});
