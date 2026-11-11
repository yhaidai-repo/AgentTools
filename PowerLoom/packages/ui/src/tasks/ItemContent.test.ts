import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ItemContent } from "./ItemContent";

const hrefs = { pbi: (adoId: number) => `/pbis/${adoId}`, pbiResult: (adoId: number, kind: string) => `/results/${kind}/PBI-${adoId}` } as TaskHrefs;

function researchResult(data: Record<string, unknown>): ItemDetail["item"] {
  return { id: "RR-1", kind: "research-result", body: "Done.", status: "final", data } as unknown as ItemDetail["item"];
}

describe("ItemContent of a research result", () => {
  it("shows the markdown of its findings and evidence formatted", () => {
    const item = researchResult({ confidence: "high", findings: ["**A-1 limit** is in `Options`"], evidence: [{ location: "docs/a.md", note: "**quoted** text" }] });
    const html = renderToStaticMarkup(createElement(ItemContent, { item, hrefs }));

    assert.match(html, /<li><strong>A-1 limit<\/strong> is in <code>Options<\/code><\/li>/);
    assert.match(html, /<strong>quoted<\/strong> text/);
    assert.doesNotMatch(html, /\*\*/);
  });
});

describe("ItemContent of a task the user created", () => {
  function userTask(status: string, data: Record<string, unknown>): ItemDetail["item"] {
    return { id: "PT-1", kind: "planning", body: "Plan the export.", status, data: { createdBy: "user", ...data } } as unknown as ItemDetail["item"];
  }

  it("shows the stored criteria of an old finished task as history", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: userTask("done", { doneWhen: "One row per order" }), hrefs }));

    assert.match(html, /Done when \(old\)/);
    assert.match(html, /One row per order/);
  });

  it("shows no criteria section for an open task or a task without stored criteria", () => {
    const open = renderToStaticMarkup(createElement(ItemContent, { item: userTask("open", { doneWhen: "One row per order" }), hrefs }));
    const plain = renderToStaticMarkup(createElement(ItemContent, { item: userTask("done", {}), hrefs }));

    assert.doesNotMatch(open, /Done when/);
    assert.doesNotMatch(plain, /Done when/);
  });
});
