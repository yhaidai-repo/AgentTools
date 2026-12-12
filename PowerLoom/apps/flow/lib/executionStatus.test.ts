import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import { executionStatusBadge } from "./executionStatus";

const idle: ExecutionAttention = { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] };

describe("executionStatusBadge", () => {
  it("says waits for you, linked to the person's task, while nothing an agent does can go on", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, waitingForItemId: "HT-1-001" } });

    assert.deepEqual(badge, { tone: "waits", label: "waits for you", title: "Waiting for you: HT-1-001", href: "/tasks/HT-1-001" });
  });

  it("says blocked with the dispatcher's reasons when its agent tasks are held for something else", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, heldReasons: ["provider limit", "no free slot"] } });

    assert.deepEqual(badge, { tone: "blocked", label: "blocked", title: "provider limit; no free slot" });
  });

  it("says running while an agent works, even with a person's task open", () => {
    assert.equal(executionStatusBadge({ status: "running", attention: { ...idle, runInProgress: true, waitingForItemId: "HT-1-001" } }).label, "running");
  });

  it("says queued, not running, when work can start but no agent slot is free", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, startable: true } });

    assert.deepEqual(badge, { tone: "queued", label: "queued", title: "Ready; waits for a free agent slot" });
  });

  it("says starting, not stalled or queued, while an agent has just got a task and its run is not active yet", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, isStarting: true, startable: true } });

    assert.deepEqual(badge, { tone: "running", label: "starting", title: "An agent got the task; its run is starting" });
  });

  it("keeps the status of an execution that is over, whatever is left open", () => {
    const badges = (["done", "failed", "cancelled"] as const).map((status) => executionStatusBadge({ status, attention: { ...idle, waitingForItemId: "HT-1-001" } }));

    assert.deepEqual(badges, [{ tone: "done", label: "done" }, { tone: "failed", label: "failed" }, { tone: "cancelled", label: "cancelled" }]);
  });

  it("says stalled, not running, for open work with no run, no start, no one to wait for and no reason (KI-013)", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, isStalled: true } });

    assert.deepEqual(badge, { tone: "blocked", label: "stalled", title: "No agent is running and nothing can start" });
  });

  it("says blocked with the step's reason, not running, when the only agent step was blocked by the runner", () => {
    const reason = "Budget exceeded: the run cost more than 30 USD. Raise planning's per-run budget or narrow the task, then Re-run.";
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, heldReasons: [reason], isStalled: false } });

    assert.deepEqual(badge, { tone: "blocked", label: "blocked", title: reason });
  });

  it("says blocked, plain, for a blocked step without a reason", () => {
    const badge = executionStatusBadge({ status: "running", attention: { ...idle, heldReasons: ["Blocked"] } });

    assert.deepEqual(badge, { tone: "blocked", label: "blocked", title: "Blocked" });
  });
});
