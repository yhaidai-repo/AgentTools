import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FindingData } from "@powerloom/core/src/models/FindingData";
import { FindingForm } from "./FindingForm";

function render(data: FindingData): string {
  return renderToStaticMarkup(createElement(FindingForm, { action: async () => ({ ok: true, message: "" }), adoId: null, itemId: "FD-1", title: "T", text: "X", data }));
}

describe("FindingForm", () => {
  it("asks an open question what holds until it is answered and its possible answers, each saying what goes in it", () => {
    const html = render({ type: "question", project: "pvs", default: ["Stage time zone"], options: ["Eastern", "UTC"] });

    assert.match(html, /Until it is answered <small>what everyone assumes meanwhile/);
    assert.match(html, /name="default"[^>]*>Stage time zone<\/textarea>/);
    assert.match(html, /Possible answers <small>one per line/);
    assert.match(html, /name="options"[^>]*>Eastern\nUTC<\/textarea>/);
  });

  it("leaves both out of a known issue", () => {
    const html = render({ type: "issue", project: "pvs" });

    assert.doesNotMatch(html, /name="default"/);
    assert.doesNotMatch(html, /name="options"/);
  });
});
