import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import { badgesOf } from "./executionBadges";
import { executionStatusBadge } from "./executionStatus";

const idle: ExecutionAttention = { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] };

describe("badgesOf", () => {
  it("gives an execution the same pill the Flows chip gives it (executionStatusBadge on its attention)", () => {
    const waiting = { ...idle, waitingForItemId: "HT-1" };
    const blocked = { ...idle, heldReasons: ["needs the plan"] };
    const attentions = new Map([["FX-1", waiting], ["FX-2", blocked], ["FX-3", { ...waiting, runInProgress: true }]]);
    const badges = badgesOf([{ id: "FX-1", status: "running" }, { id: "FX-2", status: "running" }, { id: "FX-3", status: "running" }], attentions);

    for (const [id, attention] of attentions) {
      assert.deepEqual(badges.get(id), executionStatusBadge({ status: "running", attention }), id);
    }

    assert.equal(badges.get("FX-1")?.label, "waits for you");
    assert.equal(badges.get("FX-2")?.label, "blocked");
    assert.equal(badges.get("FX-3")?.label, "running");
  });

  it("keeps the status of an execution that is over, even with an open human task", () => {
    const badges = badgesOf([{ id: "FX-4", status: "failed" }, { id: "FX-5", status: "done" }], new Map());

    assert.equal(badges.get("FX-4")?.label, "failed");
    assert.equal(badges.get("FX-5")?.label, "done");
  });
});
