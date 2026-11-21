import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb, localItem } from "@powerloom/db";
import { createActualizeTask } from "./commitVaultReview";

type ItemRow = typeof localItem.$inferSelect;

const DECISION = { vault: "work", path: "shop/orders/note.md", action: "actualize", reasons: "Outdated", suspectFacts: ["a fact"] } as never;

function recordingDb() {
  const inserted: Record<string, any>[] = [];
  const db = {
    execute: async () => ({ rows: [{ id: "WT-1" }] }),
    insert: () => ({ values: async (value: Record<string, any>) => { inserted.push(value); } }),
  } as unknown as PowerLoomDb;

  return { db, inserted };
}

describe("createActualizeTask", () => {
  it("takes the model chosen for the review task, like any task made from another", async () => {
    const { db, inserted } = recordingDb();

    await createActualizeTask(db, { id: "XT-5", data: { runModel: { model: "claude-haiku-5-5" } } } as unknown as ItemRow, 11, DECISION);

    assert.deepEqual(inserted[0].data.runModel, { model: "claude-haiku-5-5" });
    assert.equal(inserted[0].data.reviewTask, "XT-5");
  });

  it("has no model when the review task has none, or one that can't be read", async () => {
    const { db, inserted } = recordingDb();

    await createActualizeTask(db, { id: "XT-5", data: {} } as unknown as ItemRow, 11, DECISION);
    await createActualizeTask(db, { id: "XT-6", data: { runModel: { model: "" } } } as unknown as ItemRow, 12, DECISION);

    assert.deepEqual(inserted.map((value) => "runModel" in value.data), [false, false]);
  });
});
