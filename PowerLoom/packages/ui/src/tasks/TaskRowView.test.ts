import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskRow } from "@powerloom/core/src/models/TaskRow";
import { TaskKindTag } from "../components/TaskTags";
import type { TaskHrefs } from "../models/TaskHrefs";
import { TaskRowView } from "./TaskRowView";

const hrefs = { task: (task: { id: string }) => `/tasks/${task.id}`, pbi: (adoId: number) => `/pbis/${adoId}`, execution: () => "", run: (id: number) => `/runs/${id}` } as unknown as TaskHrefs;

function row(changes: Partial<TaskRow>): TaskRow {
  return { id: "Q-1", kind: "question", status: "open", assignee: "human", title: "Which plan?", pbiId: 7, parentId: null, heldBy: [], data: {}, runs: [], updatedAt: new Date("2026-12-10T08:00:00Z"), ...changes } as unknown as TaskRow;
}

const drawn = (task: TaskRow) => renderToStaticMarkup(createElement("table", null, createElement("tbody", null, createElement(TaskRowView, { row: task, hrefs }))));

describe("a task row", () => {
  it("reads an open question as a question for you", () => {
    const html = drawn(row({}));

    assert.match(html, /Question/);
    assert.match(html, />for you</);
  });

  it("reads an open fact proposal as a fact to confirm that doesn't block", () => {
    const html = drawn(row({ data: { factProposal: true } }));

    assert.match(html, /Fact to confirm/);
    assert.match(html, /doesn&#x27;t block/);
    assert.doesNotMatch(html, />for you</);
  });
});

describe("a hand-off question the Coordinator decides", () => {
  it("reads as the Coordinator's and not needing you, in the row, its tag and its state", () => {
    const html = drawn(row({ data: { coordinatorHandOff: true } }));

    assert.match(html, /Coordinator decides/);
    assert.match(html, />doesn&#x27;t need you</);
    assert.match(html, /With the Coordinator/);
    assert.doesNotMatch(html, />for you</);
    assert.doesNotMatch(html, /Waits for you/);
    assert.doesNotMatch(html, /class="human waiting"/);
  });
});

describe("the kind tag", () => {
  it("names a fact proposal Fact to confirm in the colour of human work", () => {
    assert.match(renderToStaticMarkup(createElement(TaskKindTag, { kind: "question", isFactProposal: true })), /<span class="kind-tag kind-human">Fact to confirm<\/span>/);
    assert.match(renderToStaticMarkup(createElement(TaskKindTag, { kind: "question" })), /<span class="kind-tag kind-human">Question<\/span>/);
  });
});
