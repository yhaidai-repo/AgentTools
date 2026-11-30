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
  it("shows a single run alone, without a +", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS.slice(0, 1) }));

    assert.match(html, /RUN-6742 ✓/);
    assert.doesNotMatch(html, /\+/);
  });

  it("shows the latest of two runs and +1", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS.slice(0, 2) }));

    assert.match(html, /RUN-6742 ✓/);
    assert.doesNotMatch(html, />RUN-6741/);
    assert.match(html, /\+1</);
  });

  it("shows only the latest of four runs and +3, newest first", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS }));

    assert.match(html, /RUN-6742 ✓/);
    assert.doesNotMatch(html, />RUN-6741|>RUN-6700|>RUN-6699/);
    assert.match(html, /\+3</);
    assert.ok(html.indexOf("RUN-6742") < html.indexOf("RUN-6699"));
  });

  it("names every run in the title, so a cell that is cut still says what it holds", () => {
    const html = renderToStaticMarkup(createElement(StepRuns, { runs: RUNS }));

    assert.match(html, /title="RUN-6742 ✓ RUN-6741 ✗ RUN-6700 ✓ RUN-6699 ✗"/);
  });

  it("draws nothing without runs", () => {
    assert.equal(renderToStaticMarkup(createElement(StepRuns, { runs: [] })), "");
  });
});
