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

describe("ItemContent of a question or a finding of the template", () => {
  function question(data: Record<string, unknown>, body = "Archive after 7 or 30 days?"): ItemDetail["item"] {
    return { id: "Q-1", kind: "question", body, status: "open", data } as unknown as ItemDetail["item"];
  }

  it("marks a question only the user decides", () => {
    const marked = renderToStaticMarkup(createElement(ItemContent, { item: question({ userDecides: true }), hrefs }));
    const plain = renderToStaticMarkup(createElement(ItemContent, { item: question({}), hrefs }));

    assert.match(marked, /You decide:/);
    assert.doesNotMatch(plain, /You decide:/);
  });

  function finding(data: Record<string, unknown>): ItemDetail["item"] {
    return { id: "F-1", kind: "finding", body: "OrderArchiver skips orders without an expiry.", status: "open", data } as unknown as ItemDetail["item"];
  }

  it("shows the question, why it matters and the options with the recommended one marked", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: question({ why: "The job needs a cut-off.", options: ["7 days", "30 days"], recommended: "30 days" }), hrefs }));

    assert.match(html, /<h2>Question<\/h2>[\s\S]*Archive after 7 or 30 days\?/);
    assert.match(html, /<h2>Why it matters<\/h2>[\s\S]*The job needs a cut-off\./);
    assert.match(html, /<li>7 days<\/li>/);
    assert.match(html, /<li>30 days <strong>\(recommended\)<\/strong><\/li>/);
    assert.doesNotMatch(html, /Context/);
  });

  it("leaves out the options list when the question's form shows them as controls (KI-027)", () => {
    const form = { fields: [{ id: "answer", label: "Your answer", kind: "buttons", options: ["7 days", "30 days"], required: true, default: null }] };
    const html = renderToStaticMarkup(createElement(ItemContent, { item: question({ why: "The job needs a cut-off.", options: ["7 days", "30 days"], recommended: "30 days", form }), hrefs }));

    assert.match(html, /<h2>Why it matters<\/h2>/);
    assert.doesNotMatch(html, /Options/);
  });

  it("shows the hand-off package collapsed under the question, as Context", () => {
    const item = question({ why: "x", options: [], handoffContext: "**Handed off by** PT-1 (planning): answer this.\n\nResearch status: done." });
    const html = renderToStaticMarkup(createElement(ItemContent, { item, hrefs }));

    assert.match(html, /<details class="item-context"><summary>Context<\/summary>/);
    assert.match(html, /<strong>Handed off by<\/strong> PT-1 \(planning\): answer this\./);
    assert.doesNotMatch(html, /<details[^>]* open/);
    assert.ok(html.indexOf("Why it matters") < html.indexOf("Context"));
  });

  it("shows an old question whose body holds the package as it was, without a Context part", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: question({ why: "x", options: ["A"] }, "**Handed off by** PT-1: answer this.\n\n**Question:** Which?"), hrefs }));

    assert.match(html, /Handed off by[\s\S]*Which\?/);
    assert.doesNotMatch(html, /item-context/);
  });

  it("shows a finding as finding, impact, suggested action and evidence", () => {
    const item = finding({ type: "issue", project: "shop", impact: "Those orders stay open.", action: "Archive them after 30 days.", evidence: ["RUN-812", "shop/orders/expiry.md"], default: [], options: [] });
    const html = renderToStaticMarkup(createElement(ItemContent, { item, hrefs }));

    assert.match(html, /<h2>Finding<\/h2>[\s\S]*OrderArchiver skips orders/);
    assert.match(html, /<h2>Impact<\/h2>[\s\S]*Those orders stay open\./);
    assert.match(html, /<h2>Suggested action<\/h2>[\s\S]*Archive them after 30 days\./);
    assert.match(html, /<h2>Evidence<\/h2>[\s\S]*<li>RUN-812<\/li>[\s\S]*<li>shop\/orders\/expiry\.md<\/li>/);
  });

  it("leaves out the Default and Options headings of a finding that has none", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: finding({ type: "issue", project: "shop", default: [], options: [] }), hrefs }));

    assert.doesNotMatch(html, /Default|Options|None\./);
  });

  it("shows the Default and Options of a finding that has them", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: finding({ type: "question", project: "shop", default: ["7 days"], options: ["7 days", "30 days"] }), hrefs }));

    assert.match(html, /<h2>Default<\/h2>[\s\S]*<li>7 days<\/li>/);
    assert.match(html, /<h2>Options<\/h2>[\s\S]*<li>30 days<\/li>/);
  });

  it("shows an old finding with its one text and none of the new sections", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: finding({ type: "question", project: "shop", default: ["7 days"], options: [] }), hrefs }));

    assert.match(html, /<h2>Question<\/h2>[\s\S]*OrderArchiver skips orders/);
    assert.doesNotMatch(html, /Impact|Suggested action|Evidence/);
  });
});

describe("ItemContent of a task with no text", () => {
  const review = (body: string | null) => ({ id: "CR-1", kind: "review", body, status: "open", data: { prId: 7 } }) as unknown as ItemDetail["item"];

  it("leaves out Details instead of showing a dash", () => {
    assert.doesNotMatch(renderToStaticMarkup(createElement(ItemContent, { item: review(null), hrefs })), /Details/);
  });

  it("shows Details when the task has text", () => {
    assert.match(renderToStaticMarkup(createElement(ItemContent, { item: review("Look at the lookup fixes."), hrefs })), /<h2>Details<\/h2>[\s\S]*Look at the lookup fixes\./);
  });
});

describe("ItemContent of a fact proposal", () => {
  const OLD_LINES = "Add as fact adds it to shop/shop-facts.md.\nAdd as known issue adds it to shop/shop-known-issues.md.\nReject writes nothing.";
  const proposal = (body: string, data: Record<string, unknown> = {}) => ({ id: "Q-1", kind: "question", body, status: "open", data: { fact: { project: "shop", claim: "x" }, why: "Boilerplate.", options: ["Add as fact", "Reject"], ...data } }) as unknown as ItemDetail["item"];

  it("shows the claim and one hint, without Why it matters, Options or per-button lines", () => {
    const html = renderToStaticMarkup(createElement(ItemContent, { item: proposal(`> Orders are archived.\n${OLD_LINES}`), hrefs }));

    assert.match(html, /<h2>Claim<\/h2>[\s\S]*Orders are archived\./);
    assert.match(html, /only you confirm one/);
    assert.doesNotMatch(html, /Why it matters|Options|adds it to|writes nothing|Boilerplate/);
  });
});
