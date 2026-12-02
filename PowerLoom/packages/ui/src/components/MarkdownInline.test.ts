import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownInline } from "./MarkdownInline";
import { TitledList } from "./TitledList";

describe("MarkdownInline", () => {
  it("shows bold and code formatted, in one line without a paragraph around it", () => {
    const html = renderToStaticMarkup(createElement(MarkdownInline, { text: "**A-1 gap** in `loadTaskList`" }));

    assert.equal(html, "<strong>A-1 gap</strong> in <code>loadTaskList</code>");
  });

  it("shows nothing, and does not throw, for a missing text", () => {
    assert.equal(renderToStaticMarkup(createElement(MarkdownInline, { text: null })), "");
    assert.equal(renderToStaticMarkup(createElement(MarkdownInline, {})), "");
  });

  it("shows raw HTML as text, never as markup", () => {
    const html = renderToStaticMarkup(createElement(MarkdownInline, { text: "<script>alert(1)</script>" }));

    assert.doesNotMatch(html, /<script/);
  });
});

describe("TitledList", () => {
  it("shows each item's markdown formatted, not as literal marks", () => {
    const html = renderToStaticMarkup(createElement(TitledList, { title: "Risks", items: ["**R-1** (high) → `retry`", "plain"] }));

    assert.match(html, /<li><strong>R-1<\/strong> \(high\) → <code>retry<\/code><\/li>/);
    assert.match(html, /<li>plain<\/li>/);
    assert.doesNotMatch(html, /\*\*/);
  });

  it("shows nothing for an empty list", () => {
    assert.equal(renderToStaticMarkup(createElement(TitledList, { title: "Risks", items: [] })), "");
  });
});
