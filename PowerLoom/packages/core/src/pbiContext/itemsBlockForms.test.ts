import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExistingItem } from "../models/ExistingItem";
import type { TaskRefRow } from "../models/TaskRefRow";
import { itemsBlock } from "./pbiInputs";
import { taskView } from "./readTaskRef";

const FORM = { fields: [{ id: "decision", label: "Approve the plan?", kind: "buttons", options: ["approve", "changes"] }, { id: "env", label: "Environment", kind: "select", options: ["dev", "stage"] }] };

const OPEN: ExistingItem = { id: "Q-7-001", kind: "question", status: "open", text: "Is the plan right?", resolution: null, answers: null, form: "- Approve the plan? (buttons: approve / changes), required\n- Environment (select: dev / stage)", attachmentIds: [] };
const ANSWERED: ExistingItem = { ...OPEN, id: "Q-7-002", status: "answered", resolution: "### 1. Approve the plan?\n\nchanges", answers: "- Approve the plan? → changes\n- Comment → Not before May", form: null };
const OLD: ExistingItem = { id: "AT-7-003", kind: "human", status: "done", text: "Check the log", resolution: "### 1. Read the log\n\nall green", answers: null, form: null, attachmentIds: ["ATT-4"] };

describe("<existing-items> with answer forms", () => {
  it("lists the form of an open item, the answers of an answered one as label → value, and an old answer as it was", () => {
    const block = itemsBlock([OPEN, ANSWERED, OLD]);

    assert.match(block, /- Q-7-001 \(question, open\): Is the plan right\?\n  Form:\n    - Approve the plan\? \(buttons: approve \/ changes\), required\n    - Environment \(select: dev \/ stage\)\n/);
    assert.match(block, /- Q-7-002 \(question, answered\): Is the plan right\?\n  Answer:\n    - Approve the plan\? → changes\n    - Comment → Not before May\n/);
    assert.doesNotMatch(block, /### 1\. Approve the plan/);
    assert.match(block, /- AT-7-003 \(human, done\): Check the log\n  Answer: ### 1\. Read the log\n\nall green \(see ATT-4\)/);
  });
});

describe("ref_read of an item with a form", () => {
  const row: TaskRefRow = {
    id: "Q-7-002", kind: "question", status: "answered", priority: null, title: "Plan", pbiId: 7, parentId: null, body: "Is the plan right?", resolution: "### 1. Approve the plan?\n\nchanges",
    data: { form: FORM, answer: { values: { decision: "changes" }, comment: "Not before May", by: "human", at: "2026-11-12T09:00:00Z" } },
    createdAt: new Date("2026-11-12T08:00:00Z"), closedAt: new Date("2026-11-12T09:00:00Z"), attachments: [], results: [],
  };

  it("shows the form and the answers as label → value with the comment, who and when", () => {
    const view = taskView(row) as { form: { fields: { id: string }[] }; answer: unknown };

    assert.deepEqual(view.form.fields.map((field) => field.id), ["decision", "env"]);
    assert.deepEqual(view.answer, { answers: { "Approve the plan?": "changes" }, comment: "Not before May", by: "human", at: "2026-11-12T09:00:00Z" });
  });

  it("shows none for an item without a form", () => {
    const view = taskView({ ...row, data: { why: "w" } }) as { form: unknown; answer: unknown };

    assert.deepEqual([view.form, view.answer], [null, null]);
  });
});

describe("<existing-items> with a rejected item", () => {
  it("tells the agent the user rejected it and it is not to be asked again, also not reworded", () => {
    const block = itemsBlock([{ ...OPEN, id: "Q-7-004", status: "dismissed" }]);

    assert.match(block, /- Q-7-004 \(question, rejected by the user: go on without this answer and don't ask it again, also not reworded\): Is the plan right\?/);
  });
});
