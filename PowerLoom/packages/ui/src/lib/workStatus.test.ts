import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentWorkStatus, executionWorkStatus, pbiWorkStatus, reviewWorkStatus, runWorkStatus, taskWorkStatus } from "./workStatus";

describe("a PBI's status pill", () => {
  it("reads a new PBI as neutral", () => {
    assert.deepEqual(pbiWorkStatus("new"), { tone: "neutral", label: "New" });
  });

  it("reads a PBI in progress as running", () => {
    assert.deepEqual(pbiWorkStatus("in-progress"), { tone: "running", label: "In progress" });
  });

  it("asks for attention while it waits on a person or its test failed", () => {
    assert.deepEqual(pbiWorkStatus("waiting-human"), { tone: "attention", label: "Waiting human" });
    assert.deepEqual(pbiWorkStatus("test-failed"), { tone: "attention", label: "Test failed" });
  });

  it("reads ready for dev and development as active", () => {
    assert.deepEqual(pbiWorkStatus("ready-for-dev"), { tone: "active", label: "Ready for dev" });
    assert.deepEqual(pbiWorkStatus("development"), { tone: "active", label: "Development" });
  });

  it("reads tested and done as good", () => {
    assert.deepEqual(pbiWorkStatus("tested"), { tone: "good", label: "Tested" });
    assert.deepEqual(pbiWorkStatus("done"), { tone: "good", label: "Done" });
  });

  it("reads stale and closed as off", () => {
    assert.deepEqual(pbiWorkStatus("stale"), { tone: "off", label: "Stale" });
    assert.deepEqual(pbiWorkStatus("closed"), { tone: "off", label: "Closed" });
  });
});

describe("a task's status pill", () => {
  const agentTask = { kind: "implement", status: "open", assignee: "agent:implementation", heldBy: [] as string[] };

  it("asks for attention while the task waits for you", () => {
    assert.deepEqual(taskWorkStatus({ ...agentTask, kind: "human", assignee: "human" }), { tone: "attention", label: "Waits for you" });
  });

  it("reads a held task as off", () => {
    assert.deepEqual(taskWorkStatus({ ...agentTask, heldBy: ["no free slot"] }), { tone: "off", label: "Held" });
  });

  it("reads a task an agent works on as running", () => {
    assert.deepEqual(taskWorkStatus({ ...agentTask, status: "in-progress" }), { tone: "running", label: "Running" });
  });

  it("reads an open agent task as active", () => {
    assert.deepEqual(taskWorkStatus(agentTask), { tone: "active", label: "Open" });
  });

  it("reads a done task as good", () => {
    assert.deepEqual(taskWorkStatus({ ...agentTask, status: "done" }), { tone: "good", label: "Done" });
  });

  it("reads a cancelled task as off", () => {
    assert.deepEqual(taskWorkStatus({ ...agentTask, status: "cancelled" }), { tone: "off", label: "Cancelled" });
  });
});

describe("a run's status pill", () => {
  it("reads a run in progress as running", () => {
    assert.deepEqual(runWorkStatus("running"), { tone: "running", label: "running" });
  });

  it("reads a success and a run that changed nothing as good, in their own words", () => {
    assert.deepEqual(runWorkStatus("success"), { tone: "good", label: "Succeeded" });
    assert.deepEqual(runWorkStatus("no-op"), { tone: "good", label: "No change" });
  });

  it("asks for attention when the budget stopped it", () => {
    assert.deepEqual(runWorkStatus("budget-exceeded"), { tone: "attention", label: "budget exceeded" });
  });

  it("reads a failure as bad", () => {
    assert.deepEqual(runWorkStatus("failed"), { tone: "bad", label: "failed" });
  });

  it("reads a run the user stopped as off", () => {
    assert.deepEqual(runWorkStatus("aborted"), { tone: "off", label: "aborted" });
  });
});

describe("an execution's status pill", () => {
  it("reads a running execution as running", () => {
    assert.deepEqual(executionWorkStatus({ tone: "running", label: "running" }), { tone: "running", label: "running" });
  });

  it("reads a queued execution as active, keeping the reason", () => {
    assert.deepEqual(executionWorkStatus({ tone: "queued", label: "queued", title: "Ready; waits for a free agent slot" }), { tone: "active", label: "queued", title: "Ready; waits for a free agent slot" });
  });

  it("says a waiting execution waits on you, keeping the reason and the link", () => {
    const badge = { tone: "waits", label: "waits for you", title: "Waiting for you: HT-1-001", href: "/tasks/HT-1-001" };

    assert.deepEqual(executionWorkStatus(badge), { tone: "attention", label: "Waiting on you", title: badge.title, href: badge.href });
  });

  it("asks for attention while it is blocked", () => {
    assert.deepEqual(executionWorkStatus({ tone: "blocked", label: "stalled", title: "Nothing can start" }), { tone: "attention", label: "stalled", title: "Nothing can start" });
  });

  it("reads a done execution as good", () => {
    assert.deepEqual(executionWorkStatus({ tone: "done", label: "done" }), { tone: "good", label: "done" });
  });

  it("reads a failed execution as bad", () => {
    assert.deepEqual(executionWorkStatus({ tone: "failed", label: "failed" }), { tone: "bad", label: "failed" });
  });

  it("reads a cancelled execution as off", () => {
    assert.deepEqual(executionWorkStatus({ tone: "cancelled", label: "cancelled" }), { tone: "off", label: "cancelled" });
  });
});

describe("a review's status pill", () => {
  it("reads a review not started as neutral", () => {
    assert.deepEqual(reviewWorkStatus("not reviewed", false), { tone: "neutral", label: "Not reviewed" });
  });

  it("reads a queued review as active", () => {
    assert.deepEqual(reviewWorkStatus("queued", false), { tone: "active", label: "Queued" });
  });

  it("reads a review under way as running", () => {
    assert.deepEqual(reviewWorkStatus("reviewing", false), { tone: "running", label: "Reviewing" });
  });

  it("reads a reviewed one as good", () => {
    assert.deepEqual(reviewWorkStatus("reviewed", false), { tone: "good", label: "Reviewed" });
  });

  it("reads a failed review as bad", () => {
    assert.deepEqual(reviewWorkStatus("failed", false), { tone: "bad", label: "Failed" });
  });

  it("reads a closed review as off whatever its last state", () => {
    assert.deepEqual(reviewWorkStatus("reviewed", true), { tone: "off", label: "Closed" });
  });
});

describe("an agent's status pill", () => {
  it("asks for attention while the agent is paused", () => {
    assert.deepEqual(agentWorkStatus(true, true), { tone: "attention", label: "Paused" });
  });

  it("reads an enabled agent as good", () => {
    assert.deepEqual(agentWorkStatus(true, false), { tone: "good", label: "On" });
  });

  it("reads a disabled agent as off", () => {
    assert.deepEqual(agentWorkStatus(false, false), { tone: "off", label: "Off" });
  });
});
