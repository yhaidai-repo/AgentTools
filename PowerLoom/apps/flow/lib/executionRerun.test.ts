import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { HOW, PICKED_STEPS, START_OVER, actionsOffered, followingOf, gridActionsOffered, isStartOver, itemBlockingContinueOf, rerunGroups, rerunMessage, rerunNodeIds, rerunPlanOf, startOverMessage, stepNamesOf } from "./executionRerun";
import type { ExecutionView, StepView } from "./views";

const at = { x: 0, y: 0 };

const definition: FlowDefinition = {
  nodes: [
    { id: "build", type: "agent", agent: "build", kind: "implement", title: "Build {target}", runs: 1, position: at },
    { id: "plan", type: "agent", agent: "plan", kind: "planning", title: "Plan {target}", runs: 1, position: at },
    { id: "review", type: "agent", agent: "review", kind: "review", title: "Review", runs: 1, position: at },
  ],
  edges: [
    { id: "e1", from: "plan", to: "build", kind: "required" },
    { id: "e2", from: "build", to: "review", kind: "optional" },
  ],
};

// The page names a step by its agent's label.
const labels = new Map([["plan", "Planner"], ["build", "Builder"], ["review", "Reviewer"]]);

function step(nodeId: string, status: StepView["status"], extra: Partial<StepView> = {}): StepView {
  return { nodeId, itemId: `XT-${nodeId}`, status, runs: 0, lastRunId: null, agent: nodeId, kind: "k", taskUrl: null, runUrl: null, agentUrl: "", ...extra };
}

function view(status: ExecutionView["status"], steps: StepView[], extra: Partial<ExecutionView> = {}): ExecutionView {
  return { id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "" }, title: "PBI-7", definition, steps, runs: [], loops: [], progress: { done: 0, total: 0 }, usage: { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 }, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] }, ...extra };
}

const NO_STEPS = { steps: [] as StepView[], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] as string[] } };

describe("which actions a grid line is offered", () => {
  it("is Stop while it runs and Resume on a cancelled or failed one, as the page offers them; a done one has neither", () => {
    assert.deepEqual(gridActionsOffered({ status: "running", startedOverAs: null }), { rerun: false, cancel: true });
    assert.deepEqual(gridActionsOffered({ status: "cancelled", startedOverAs: null }), { rerun: true, cancel: false });
    assert.deepEqual(gridActionsOffered({ status: "failed", startedOverAs: null }), { rerun: true, cancel: false });
    assert.deepEqual(gridActionsOffered({ status: "done", startedOverAs: null }), { rerun: false, cancel: false });
  });

  it("has nothing for an execution that was re-run, except Stop while it still runs", () => {
    assert.deepEqual(gridActionsOffered({ status: "cancelled", startedOverAs: "FX-9" }), { rerun: false, cancel: false });
    assert.deepEqual(gridActionsOffered({ status: "running", startedOverAs: "FX-9" }), { rerun: false, cancel: true });
  });
});

describe("which actions an execution is offered", () => {
  it("is Continue and Re-run unless it runs, and Cancel while it runs (Continue only with a stopped step to pick up)", () => {
    assert.deepEqual((["failed", "cancelled", "done"] as const).map((status) => actionsOffered({ ...NO_STEPS, status, startedOverAs: null })), Array(3).fill({ rerun: true, startOver: true, cancel: false }));
    assert.deepEqual(actionsOffered({ ...NO_STEPS, status: "running", startedOverAs: null }), { rerun: false, startOver: true, cancel: true });
  });

  it("is neither Continue nor Re-run once the execution was re-run, and still Cancel while it runs", () => {
    for (const status of ["failed", "cancelled", "done", "running"] as const) {
      assert.deepEqual(actionsOffered({ ...NO_STEPS, status, startedOverAs: "FX-9" }), { rerun: false, startOver: false, cancel: status === "running" }, status);
    }
  });

  it("offers Continue on a running execution between runs with a blocked step, Cancel still available", () => {
    const stopped = { steps: [step("plan", "done"), step("build", "blocked")], attention: NO_STEPS.attention };

    assert.deepEqual(actionsOffered({ ...stopped, status: "running", startedOverAs: null }), { rerun: true, startOver: true, cancel: true });
  });

  it("does not offer Continue on a running execution while a run works, with no stopped step, or when the stopped step waits for a person", () => {
    const blocked = [step("build", "blocked")];
    const working = { ...NO_STEPS.attention, runInProgress: true };

    assert.equal(actionsOffered({ steps: blocked, attention: working, status: "running", startedOverAs: null }).rerun, false);
    assert.equal(actionsOffered({ steps: [step("plan", "done"), step("build", "in-progress"), step("review", "blocked")], attention: NO_STEPS.attention, status: "running", startedOverAs: null }).rerun, false);
    assert.equal(actionsOffered({ steps: [step("plan", "done"), step("build", "open")], attention: NO_STEPS.attention, status: "running", startedOverAs: null }).rerun, false);
    assert.equal(actionsOffered({ steps: [step("build", "blocked", { waitsOnPeople: ["Q-1"] })], attention: NO_STEPS.attention, status: "running", startedOverAs: null }).rerun, false);
    assert.equal(actionsOffered({ steps: [step("build", "blocked", { awaitsApproval: "HT-2" })], attention: NO_STEPS.attention, status: "running", startedOverAs: null }).rerun, false);
  });

  it("names the person's item that keeps the only stopped steps of a running execution from continuing", () => {
    assert.equal(itemBlockingContinueOf({ status: "running", steps: [step("build", "blocked", { waitsOnPeople: ["Q-1"] })] }), "Q-1");
    assert.equal(itemBlockingContinueOf({ status: "running", steps: [step("build", "blocked", { waitsOnPeople: ["Q-1"] }), step("review", "blocked")] }), undefined);
    assert.equal(itemBlockingContinueOf({ status: "failed", steps: [step("build", "blocked", { waitsOnPeople: ["Q-1"] })] }), undefined);
  });
});

describe("the steps of an execution as the dialogs name them", () => {
  it("are in the order the flow runs them, named as the stations are: by their agent's label", () => {
    const names = stepNamesOf(view("done", [step("build", "done"), step("plan", "done"), step("review", "pending", { itemId: null })]), labels);

    assert.deepEqual(names.map(({ nodeId, name }) => [nodeId, name]), [["plan", "Planner"], ["build", "Builder"], ["review", "Reviewer"]]);
  });

  it("add the kind to a name two steps share, and fall back to the agent's id without a label", () => {
    const shared = new Map([["plan", "Agent"], ["build", "Agent"]]);
    const names = stepNamesOf(view("done", [step("plan", "done", { kind: "planning" }), step("build", "done", { kind: "implement" }), step("review", "done")]), shared);

    assert.deepEqual(names.map(({ name }) => name), ["Agent (planning)", "Agent (implement)", "review"]);
  });

  it("know the steps that follow others through the flow's calls, in order, never the others themselves", () => {
    const names = stepNamesOf(view("failed", []), labels);

    assert.deepEqual(followingOf(definition, ["plan"], [{ nodeId: "plan", name: "Planner" }, { nodeId: "build", name: "Builder" }, { nodeId: "review", name: "Reviewer" }]).map((found) => found.nodeId), ["build", "review"]);
    assert.deepEqual(followingOf(definition, ["plan", "build"], [{ nodeId: "plan", name: "Planner" }, { nodeId: "build", name: "Builder" }, { nodeId: "review", name: "Reviewer" }]).map((found) => found.nodeId), ["review"]);
    assert.deepEqual(followingOf(definition, ["review"], [{ nodeId: "review", name: "Reviewer" }]), []);
    assert.deepEqual(names, []);
  });
});

describe("what Continue reopens", () => {
  it("is, for a failed or cancelled execution, the cancelled, dismissed, blocked and failed-open steps, never a done or fresh open one", () => {
    const plan = rerunPlanOf(view("failed", [step("plan", "done", { runs: 1 }), step("build", "cancelled"), step("review", "open", { runs: 2, hasFailed: true })]), labels);

    assert.deepEqual(plan.kind === "stopped" ? plan.steps : null, [{ nodeId: "build", name: "Builder" }, { nodeId: "review", name: "Reviewer" }]);

    const others = rerunPlanOf(view("cancelled", [step("plan", "blocked"), step("build", "dismissed"), step("review", "open", { runs: 3 })]), labels);

    assert.deepEqual(others.kind === "stopped" ? others.steps.map((found) => found.nodeId) : null, ["plan", "build"]);
  });

  it("names the steps that follow the reopened ones", () => {
    const plan = rerunPlanOf(view("cancelled", [step("plan", "cancelled"), step("build", "pending", { itemId: null }), step("review", "pending", { itemId: null })]), labels);

    assert.deepEqual(plan.kind === "stopped" ? plan.following.map((found) => found.name) : null, ["Builder", "Reviewer"]);
  });

  it("is refused, naming the step, when a step the execution needs was deleted", () => {
    const plan = rerunPlanOf(view("failed", [step("plan", "deleted")]), labels);

    assert.deepEqual(plan, { kind: "refused", reason: "Planner (XT-plan) was deleted, so FX-3 can't carry on; re-run it instead." });
    assert.deepEqual(rerunGroups(plan), []);
  });

  it("is, for a done execution, the steps with a task, only the done ones choosable and the others saying why", () => {
    const plan = rerunPlanOf(view("done", [step("plan", "done"), step("build", "open", { runs: 1 }), step("review", "skipped", { itemId: null })]), labels);

    assert.deepEqual(plan.kind === "pick" ? plan.steps.map((found) => [found.nodeId, found.isDone, found.whyNot]) : null, [["plan", true, null], ["build", false, "Only a done step can be continued; this one is open."]]);
  });
});

describe("the Continue window", () => {
  it("names the steps that reopen and those that follow, says the done ones stay and that the runs are paid and start at once", () => {
    const execution = view("failed", [step("plan", "done", { runs: 1 }), step("build", "cancelled"), step("review", "pending", { itemId: null })]);
    const message = rerunMessage(execution, rerunPlanOf(execution, labels));

    assert.match(message, /Continue FX-3\? It reopens Builder; its done steps stay done\. Then Reviewer follows when its predecessor hands off\./);
    assert.match(message, /paid agent runs, and they start at once/);
  });

  it("says several following steps follow as their predecessors hand off", () => {
    const execution = view("cancelled", [step("plan", "cancelled"), step("build", "pending", { itemId: null }), step("review", "pending", { itemId: null })]);

    assert.match(rerunMessage(execution, rerunPlanOf(execution, labels)), /Then Builder, Reviewer follow as their predecessors hand off\./);
  });

  it("says a cancelled execution with nothing stopped only resumes, and asks nothing", () => {
    const execution = view("cancelled", [step("plan", "in-progress")]);
    const plan = rerunPlanOf(execution, labels);

    assert.match(rerunMessage(execution, plan), /No step is stopped, so it goes on where it was/);
    assert.deepEqual(rerunGroups(plan), []);
  });

  it("says, for a done execution, that a reopened step that hands off again starts the steps after it again, as new tasks", () => {
    const execution = view("done", [step("plan", "done"), step("build", "done"), step("review", "done")]);
    const message = rerunMessage(execution, rerunPlanOf(execution, labels));

    assert.match(message, /A reopened step that hands off again starts the steps after it again, as new tasks \(Planner → Builder, Reviewer; Builder → Reviewer\)\./);
    assert.match(message, /paid agent runs/);
  });

  it("asks continue or run from scratch, and for a done execution which steps, at least one, the open ones disabled with their reason", () => {
    const stopped = rerunPlanOf(view("failed", [step("build", "cancelled")]), labels);
    const picking = rerunPlanOf(view("done", [step("plan", "done"), step("build", "open", { runs: 1 })]), labels);

    assert.deepEqual(rerunGroups(stopped).map((group) => [group.name, group.mode, group.min, group.initial]), [[HOW, "one", 1, ["continue"]]]);
    assert.deepEqual(rerunGroups(picking).map((group) => [group.name, group.mode, group.min]), [[PICKED_STEPS, "many", 1], [HOW, "one", 1]]);
    assert.deepEqual(rerunGroups(picking)[0].options.map((option) => [option.value, option.disabled, option.title]), [["plan", false, undefined], ["build", true, "Only a done step can be continued; this one is open."]]);
  });

  it("sends the picked steps of a done execution and none for the others, and reads the run-from-scratch choice", () => {
    const picking = rerunPlanOf(view("done", [step("plan", "done")]), labels);
    const stopped = rerunPlanOf(view("failed", [step("plan", "cancelled")]), labels);

    assert.deepEqual(rerunNodeIds(picking, { [PICKED_STEPS]: ["plan"], [HOW]: ["continue"] }), ["plan"]);
    assert.deepEqual(rerunNodeIds(stopped, { [HOW]: ["continue"] }), []);
    assert.equal(isStartOver({ [HOW]: [START_OVER] }), true);
    assert.equal(isStartOver({ [HOW]: ["continue"] }), false);
  });
});

describe("the Re-run window", () => {
  it("names the steps that run again from the start and the cost, and the task copy for a task target", () => {
    const task = view("done", [step("plan", "done"), step("build", "done"), step("review", "skipped", { itemId: null })], { target: { kind: "task", label: "FT-1", url: "" } });
    const message = startOverMessage(task, labels);

    assert.match(message, /Re-run FX-3\? A new execution runs the whole flow again for FT-1 \(Planner → Builder → Reviewer\)/);
    assert.match(message, /The task is copied/);
    assert.match(message, /paid agent runs, and they start at once/);
  });

  it("says a running execution is cancelled first", () => {
    assert.match(startOverMessage(view("running", [step("plan", "in-progress")]), labels), /FX-3 is running: it is cancelled first\./);
    assert.doesNotMatch(startOverMessage(view("failed", [step("plan", "cancelled")]), labels), /cancelled first/);
  });
});
