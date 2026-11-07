import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attachment, localItem, type PowerLoomDb } from "@powerloom/db";
import { taskPlanContext } from "./taskPlanContext";

type ItemRow = typeof localItem.$inferSelect;

const ROOT = { id: "TT-001", title: "Export orders", body: "Export the orders as CSV.", data: { doneWhen: "One row per order" } } as unknown as ItemRow;
const PLANNING = { id: "DT-003" } as unknown as ItemRow;

const QUESTION = { id: "Q-002", kind: "question", status: "done", title: "Which delimiter?", body: "Which delimiter does the CSV use?", resolution: "A semicolon." };
const FILE = { id: 5, fileName: "sample.csv", sourceUrl: null, itemId: "Q-002", textChars: 120 };

// Serves each table's select with its rows, whatever the tree query asks for.
function dbWith(rows: { items?: unknown[]; attachments?: unknown[] }): PowerLoomDb {
  const served = (table: unknown) => (table === localItem ? rows.items ?? [] : table === attachment ? rows.attachments ?? [] : []);

  return { select: () => ({ from: (table: unknown) => ({ where: () => ({ orderBy: async () => served(table) }) }) }) } as unknown as PowerLoomDb;
}

describe("taskPlanContext", () => {
  it("is the root task's description and criteria, its files and the questions its agents asked with their answers", async () => {
    const context = await taskPlanContext(dbWith({ items: [QUESTION], attachments: [FILE] }), PLANNING, ROOT);

    assert.match(context, /^Plan the implementation of this task \(task DT-003\)\./);
    assert.match(context, /<task>\nId: TT-001\nTitle: Export orders\nDescription: Export the orders as CSV\.\nAcceptance criteria: One row per order\n<\/task>/);
    assert.match(context, /- ATT-5 sample\.csv \(for Q-002; 120 chars\)/);
    assert.match(context, /Questions and tasks this task already has\./);
    assert.match(context, /- Q-002 \(question, done\): Which delimiter does the CSV use\?\n {2}Answer: A semicolon\. \(see ATT-5\)/);
  });

  it("says so when the task has no files and no questions yet, and leaves out criteria it doesn't have", async () => {
    const context = await taskPlanContext(dbWith({}), PLANNING, { ...ROOT, data: null, body: null });

    assert.match(context, /Description: -\n<\/task>/);
    assert.match(context, /<attachments>none<\/attachments>/);
    assert.match(context, /<existing-items>none<\/existing-items>/);
  });
});
