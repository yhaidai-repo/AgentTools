import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PriceBook } from "./PriceBook";
import { SubSessionSpend } from "./SubSessionSpend";

// Opus 5.5: cache read $0.20, output $20 and cache write $8 per million tokens; Haiku 4.5: $0.10, $5 and $2.
function near(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
}

describe("SubSessionSpend", () => {
  it("adds each turn's re-read context and what the context grew by, at the sub-agent's model", () => {
    const spend = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 100_000, toolUses: 1 });
    near(spend.costUsd, 0.02 + 2.8);

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 150_000, toolUses: 3 });
    near(spend.costUsd, 2.82 + 0.06 + 1.4);
  });

  it("starts again from each sub-agent's current progress once the usage caught up", () => {
    const spend = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 150_000, toolUses: 3 });
    spend.settle();
    near(spend.costUsd, 0);

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 160_000, toolUses: 4 });
    near(spend.costUsd, 0.032 + 0.28);
  });

  it("takes what the usage booked out of the estimate, never below zero, and keeps tracking from there", () => {
    const spend = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 100_000, toolUses: 1 });
    spend.book(1);
    near(spend.costUsd, 2.82 - 1);

    spend.book(100);
    near(spend.costUsd, 0);

    spend.progress("planner", "claude-opus-5-5", { totalTokens: 150_000, toolUses: 3 });
    near(spend.costUsd, 0.06 + 1.4);
  });

  it("prices a sub-agent whose model no reply has named yet at the run's own model", () => {
    const spend = new SubSessionSpend(new PriceBook(), "claude-haiku-4-5");

    spend.progress("mapper", null, { totalTokens: 100_000, toolUses: 1 });
    near(spend.costUsd, 0.01 + 0.7);
  });
});
