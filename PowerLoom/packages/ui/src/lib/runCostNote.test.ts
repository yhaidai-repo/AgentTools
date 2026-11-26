import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runCostNote } from "./runCostNote";

describe("the note under a run's cost", () => {
  it("says a budget-aborted run includes the running sub-agents' estimate and why it stopped", () => {
    const note = runCostNote({ costUsd: 30.5, bookedCostUsd: 10.57, accountingComplete: false, providerCostUsd: null });

    assert.equal(note, "Stopped at its per-run budget: includes ≈ $19.93 estimated for running sub-agents ($10.57 booked)");
  });

  it("is as before for a run without a final usage", () => {
    assert.equal(runCostNote({ costUsd: 1, accountingComplete: false, providerCostUsd: null }), "Final usage is missing: counted at the tokens it used");
  });

  it("is as before for a complete run", () => {
    assert.equal(runCostNote({ costUsd: 1, accountingComplete: true, providerCostUsd: 1.2 }), "provider $1.20");
    assert.equal(runCostNote({ costUsd: 1, accountingComplete: true, providerCostUsd: null }), undefined);
  });
});
