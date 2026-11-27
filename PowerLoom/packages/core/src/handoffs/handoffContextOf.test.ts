import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ItemDetail } from "../models/ItemDetail";
import type { TaskRefRow } from "../models/TaskRefRow";
import { taskView } from "../pbiContext/readTaskRef";
import { showsHandoff } from "../tasks/showsHandoff";
import { handoffContextOf } from "./handoffContextOf";

const STEP = { action: "Check", source: "portal", resource: "Cosmos", query: null, timeRange: null, reportBack: "The TTL" };
const PACKAGE = "**Handed off by** PT-1 (planning): answer this.\n\nResearch status: done.";

function item(kind: string, data: unknown): ItemDetail["item"] {
  return { id: "X-1", kind, data } as unknown as ItemDetail["item"];
}

describe("handoffContextOf", () => {
  it("reads the package a question or human task keeps apart from its body", () => {
    assert.equal(handoffContextOf({ why: "x", handoffContext: PACKAGE }), PACKAGE);
  });

  it("is null for an item without one, an empty one and data that is not an object", () => {
    assert.equal(handoffContextOf({ why: "x" }), null);
    assert.equal(handoffContextOf({ handoffContext: "  " }), null);
    assert.equal(handoffContextOf({ handoffContext: 5 }), null);
    assert.equal(handoffContextOf(null), null);
    assert.equal(handoffContextOf(undefined), null);
  });
});

describe("showsHandoff", () => {
  const structured = { why: "w", solves: "s", steps: [STEP] };

  it("keeps showing the hand-off of an older structured human task, read from the hand-off rows", () => {
    assert.equal(showsHandoff(item("human", structured)), true);
  });

  it("leaves a human task with its own handoffContext to its collapsed Context part", () => {
    assert.equal(showsHandoff(item("human", { ...structured, handoffContext: PACKAGE })), false);
  });

  it("does not show one for a question", () => {
    assert.equal(showsHandoff(item("question", { why: "w", handoffContext: PACKAGE })), false);
  });
});

describe("ref_read of a question made by a hand-off", () => {
  it("returns the package in full in its data, next to the short body", () => {
    const row: TaskRefRow = { id: "Q-1", kind: "question", status: "open", priority: null, title: "Archive?", pbiId: 7, parentId: "PT-1", body: "Archive after 7 or 30 days?", resolution: null, data: { why: "w", options: ["7 days"], handoffContext: PACKAGE }, createdAt: new Date(0), closedAt: null, attachments: [], results: [] };

    const view = taskView(row) as { body: string; data: { handoffContext: string } };

    assert.equal(view.body, "Archive after 7 or 30 days?");
    assert.equal(view.data.handoffContext, PACKAGE);
  });
});
