import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OlderNeedYouHint } from "./OlderNeedYouHint";

Object.assign(globalThis, { React });

function render(count: number, widerRange: string | null): string {
  return renderToStaticMarkup(createElement(OlderNeedYouHint, { count, widerRange, pill: "you", search: "", scope: null }));
}

describe("the hint about items waiting on you", () => {
  it("says the items waiting on you had no activity in the period", () => {
    assert.match(render(2, "all"), /2 items waiting on you had no activity in this period · <a [^>]*>Show<\/a>/);
  });

  it("uses the singular for one item", () => {
    assert.match(render(1, "all"), /1 item waiting on you had no activity in this period/);
  });

  it("shows nothing without such an item or a wider period", () => {
    assert.equal(render(0, "all"), "");
    assert.equal(render(2, null), "");
  });
});
