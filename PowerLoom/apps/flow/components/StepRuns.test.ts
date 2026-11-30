import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StepRuns } from "./StepRuns";

Object.assign(globalThis, { React });

const RUNS = [
  { id: 6742, outcome: "done" },
  { id: 6741, outcome: "failed" },
  { id: 6700, outcome: "done" },
  { id: 6699, outcome: "failed" },
];

describe("a step's runs", () => {
  it("shows the latest two and counts the rest", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS }));

    assert.match(html, /RUN-6742 ✓/);
    assert.match(html, /RUN-6741 ✗/);
    assert.doesNotMatch(html, />RUN-6700/);
    assert.match(html, /\+2</);
  });

  it("names every run in the title, so a cell that is cut still says what it holds", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS }));

    assert.match(html, /title="RUN-6742 ✓ RUN-6741 ✗ RUN-6700 ✓ RUN-6699 ✗"/);
  });

  it("draws nothing without runs", () => {
    assert.equal(renderToStaticMarkup(createElement(StepRuns, { runs: [] })), "");
  });
});
