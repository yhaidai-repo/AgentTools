import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskSearchBox } from "./TaskSearchBox";

describe("TaskSearchBox", () => {
  it("keeps the filters and the scope it is given, and leaves out an empty one", () => {
    const shown = renderToStaticMarkup(createElement(TaskSearchBox, { search: "", hidden: { status: "all", flow: "FL-1", range: "" } }));

    assert.match(shown, /<input type="hidden" name="status" value="all"\/>/);
    assert.match(shown, /<input type="hidden" name="flow" value="FL-1"\/>/);
    assert.doesNotMatch(shown, /name="range"/);
  });

  it("searches title or id under the name q, showing the text it was given", () => {
    const shown = renderToStaticMarkup(createElement(TaskSearchBox, { search: "39657-018", hidden: {} }));

    assert.match(shown, /name="q"/);
    assert.match(shown, /value="39657-018"/);
  });
});
