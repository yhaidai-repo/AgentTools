import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemListRow } from "../models/ItemListRow";
import { ItemList } from "./ItemList";

const hrefs = { item: (item: { id: string }) => `/tasks/${item.id}`, execution: (id: string) => `/executions/${id}` };

function row(changes: Partial<ItemListRow>): ItemListRow {
  return { id: "Q-1", kind: "question", status: "open", assignee: "human", title: "Which plan?", heldBy: [], data: null, flowExecutionId: null, parentId: null, pbiId: 7, ...changes };
}

const drawn = (item: ItemListRow) => renderToStaticMarkup(createElement(ItemList, { items: [item], empty: "", hrefs }));

describe("the item list's state text", () => {
  it("reads an open question as waiting for you", () => {
    assert.match(drawn(row({})), /waits for you/);
  });

  it("reads an open fact proposal as a fact to confirm that doesn't block, by its data or its flag", () => {
    for (const fact of [row({ data: { fact: { claim: "x" } } }), row({ isFactProposal: true })]) {
      const html = drawn(fact);

      assert.match(html, /fact to confirm · doesn&#x27;t block/);
      assert.doesNotMatch(html, /waits for you/);
    }
  });

  it("reads a closed fact proposal by its status", () => {
    assert.match(drawn(row({ status: "answered", isFactProposal: true })), />answered</);
  });

  // FX-304 / Q-39391-007
  it("reads an open hand-off question the Coordinator decides as not needing you, by its flag only", () => {
    const html = drawn(row({ isCoordinatorHandOff: true, data: { workerHandOff: {} } }));

    assert.match(html, /Coordinator decides · doesn&#x27;t need you/);
    assert.doesNotMatch(html, /waits for you/);
    assert.doesNotMatch(html, /dot warn/);
  });

  it("reads a hand-off question as waiting for you when nothing says the Coordinator decides it (an Ask flow)", () => {
    assert.match(drawn(row({ data: { workerHandOff: {} } })), /waits for you/);
  });

  it("does not take a human task with a fact key for a fact proposal", () => {
    assert.match(drawn(row({ kind: "human", data: { fact: {} } })), /waits for you/);
  });
});
