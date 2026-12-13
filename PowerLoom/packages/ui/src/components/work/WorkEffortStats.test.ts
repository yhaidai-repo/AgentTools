import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkEffortStats } from "./WorkEffortStats";

const MINUTE_MS = 60_000;
const TOTALS = { runs: 2, tokens: 200, costUsd: 10, durationMs: 196 * MINUTE_MS, workingMs: 90 * MINUTE_MS };

describe("the Agent time tile", () => {
  it("shows the runs' own clock and names the provider's working time on hover", () => {
    const html = renderToStaticMarkup(createElement(WorkEffortStats, { totals: TOTALS }));

    assert.match(html, /Agent time<\/div><div class="hero-stat-value">3h 16m</);
    assert.match(html, /title="Wall-clock time of the runs; a running run counts to now\. The provider reported 1h 30m of working time\."/);
  });
});
