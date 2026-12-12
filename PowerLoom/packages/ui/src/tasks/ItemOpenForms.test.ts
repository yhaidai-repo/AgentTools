import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { TaskHrefs } from "../models/TaskHrefs";
import { InlineItem } from "./InlineItem";
import { ItemOpenForms } from "./ItemOpenForms";

const hrefs = {} as TaskHrefs;
const noAction = async () => ({ ok: true, message: "" });

function item(kind: string, status: string, data: Record<string, unknown>): ItemDetail["item"] {
  return { id: "F-1", pbiId: null, kind, title: "T", body: "OrderArchiver skips orders.", status, assignee: "human", data } as unknown as ItemDetail["item"];
}

const forms = (row: ItemDetail["item"]) => renderToStaticMarkup(createElement(ItemOpenForms, { item: row, hrefs, close: noAction, submitFinding: noAction, accept: "*" }));

describe("ItemOpenForms", () => {
  it("gives a finding Submit to vault, then the close form", () => {
    const html = forms(item("finding", "open", { type: "issue", project: "shop" }));

    assert.match(html, /<h2>Submit to vault<\/h2>[\s\S]*<h2>Or close it here<\/h2>[\s\S]*Dismiss/);
    assert.ok(html.indexOf("Submit to vault") < html.indexOf("Or close it here"));
  });

  it("says a finding that is being added is, and shows no form", () => {
    const html = forms(item("finding", "in-progress", { type: "issue", project: "shop" }));

    assert.match(html, /Being added to the register/);
    assert.doesNotMatch(html, /<form|Dismiss/);
  });

  it("gives a question its answer form", () => {
    const html = forms(item("question", "open", { why: "x", options: ["A", "B"] }));

    assert.match(html, /<h2>Your answer<\/h2>/);
    assert.doesNotMatch(html, /Submit to vault/);
  });
});

describe("InlineItem", () => {
  it("shows a finding's row the same forms as its page, and no empty Options heading", () => {
    const row = item("finding", "open", { type: "issue", project: "shop", default: [], options: [] });
    const html = renderToStaticMarkup(createElement(InlineItem, { item: row, hrefs, close: noAction, submitFinding: noAction, accept: "*" }));

    assert.ok(html.includes(forms(row).replace(/<script>[\s\S]*$/, "")));
    assert.doesNotMatch(html, /Options|None\./);
  });
});
