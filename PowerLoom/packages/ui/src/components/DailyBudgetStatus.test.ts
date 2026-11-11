import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DailyBudgetStatus } from "./DailyBudgetStatus";

function line(props: Parameters<typeof DailyBudgetStatus>[0]): string {
  return renderToStaticMarkup(createElement(DailyBudgetStatus, props)).replace(/<[^>]+>/g, "");
}

describe("the Spending line", () => {
  it("says how many runs the day's sum estimates", () => {
    assert.match(line({ spentUsd: 0.59, limitUsd: 100, estimatedRuns: 1 }), /^Used today: \$0\.59 of \$100\.00 \(1 run estimated\)\./);
    assert.match(line({ spentUsd: 4.2, limitUsd: 100, estimatedRuns: 2 }), /Used today: \$4\.20 of \$100\.00 \(2 runs estimated\)\./);
  });

  it("is as before when nothing is estimated", () => {
    assert.match(line({ spentUsd: 0.59, limitUsd: 100 }), /^Used today: \$0\.59 of \$100\.00\./);
    assert.doesNotMatch(line({ spentUsd: 0, limitUsd: 100 }), /estimated|Unknown/);
  });
});
