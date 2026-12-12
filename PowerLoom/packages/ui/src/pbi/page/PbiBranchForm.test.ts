import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PbiBranchForm } from "./PbiBranchForm";

Object.assign(globalThis, { React });

const action = async () => ({ ok: true, message: "" });

function render(hasBase: boolean, branch = "", base = ""): string {
  return renderToStaticMarkup(createElement(PbiBranchForm, { adoId: 7, branch, base, hasBase, action }));
}

describe("the PBI's work branch form", () => {
  it("asks a top-level PBI for its base branch too", () => {
    const html = render(true, "feature/7-order-archive", "Production/7.267");

    assert.match(html, /name="base"/);
    assert.match(html, /value="Production\/7\.267"/);
  });

  it("gives a child item no base field: its base stays on the top of its parents", () => {
    assert.doesNotMatch(render(false, "feature/7-order-archive"), /name="base"/);
  });

  it("starts from the saved branch and suggests a name when none is saved", () => {
    assert.match(render(true, "feature/7-order-archive"), /name="branch"[^>]*value="feature\/7-order-archive"/);
    assert.match(render(true), /placeholder="feature\/7-short-title"/);
  });
});
