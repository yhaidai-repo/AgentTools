import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Chosen } from "@powerloom/ui";
import type { ExecutionActionDeps } from "@/models/ExecutionActionDeps";
import { cancelExecution, rerunExecution, startExecutionOver } from "./executionActionRunner";
import type { ExecutionView, StepView } from "./views";

const at = { x: 0, y: 0 };
const labels = new Map([["plan", "Planner"], ["build", "Builder"]]);

function step(nodeId: string, status: StepView["status"]): StepView {
  return { nodeId, itemId: `XT-${nodeId}`, status, runs: 0, lastRunId: null, agent: nodeId, kind: "k", taskUrl: null, runUrl: null, agentUrl: "" };
}

function view(status: ExecutionView["status"], steps: StepView[]): ExecutionView {
  const definition = { nodes: [{ id: "plan", type: "agent" as const, agent: "plan", kind: "planning", title: "Plan", runs: 1, position: at }, { id: "build", type: "agent" as const, agent: "build", kind: "implement", title: "Build", runs: 1, position: at }], edges: [{ id: "e1", from: "plan", to: "build", kind: "required" as const }] };

  return { id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "" }, title: "PBI-7", definition, steps, runs: [], loops: [], progress: { done: 0, total: 0 }, usage: { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 }, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] } };
}

// The windows and server actions are faked: what the action asks and sends is recorded.
function fakes(answers: { chosen?: Chosen | null; confirmed?: boolean; rerun?: { ok: false; error: string }; startOver?: { ok: false; error: string }; cancel?: { ok: false; error: string }; warnings?: string[] } = {}) {
  const sent: unknown[][] = [];
  const asked: unknown[] = [];
  const told: string[] = [];
  const handled: string[] = [];
  const deps = {
    choose: async (options: unknown) => (asked.push(options), answers.chosen === undefined ? { how: ["continue"] } : answers.chosen),
    confirm: async (options: unknown) => (asked.push(options), answers.confirmed ?? true),
    notify: async (message: string) => void told.push(message),
    rerun: async (...args: unknown[]) => (sent.push(["rerun", ...args]), answers.rerun ?? { ok: true as const, value: { status: "running" } }),
    startOver: async (...args: unknown[]) => (sent.push(["startOver", ...args]), answers.startOver ?? { ok: true as const, value: { executionId: "FX-9", warnings: answers.warnings ?? [] } }),
    cancel: async (...args: unknown[]) => (sent.push(["cancel", ...args]), answers.cancel ?? { ok: true as const, value: { status: "cancelled", warnings: answers.warnings ?? [] } }),
  } as unknown as ExecutionActionDeps;
  const handlers = { onRerun: async () => void handled.push("rerun"), onStartedOver: async (id: string) => void handled.push(`started ${id}`), onCancelled: async () => void handled.push("cancelled") };

  return { deps, handlers, sent, asked, told, handled };
}

describe("Continue of an execution", () => {
  it("asks first, then sends no steps for a failed execution and whether the steps run from scratch", async () => {
    const { deps, handlers, sent, handled } = fakes({ chosen: { how: ["start-over"] } });

    const result = await rerunExecution(view("failed", [step("plan", "done"), step("build", "cancelled")]), labels, deps, handlers);

    assert.deepEqual(sent, [["rerun", "FX-3", [], true]]);
    assert.deepEqual([result, handled], [{ problem: null, executionId: null }, ["rerun"]]);
  });

  it("continues a running execution's blocked step, asking in a window titled Continue", async () => {
    const { deps, handlers, sent, asked, handled } = fakes({ chosen: { how: ["continue"] } });

    await rerunExecution(view("running", [step("plan", "done"), step("build", "blocked")]), labels, deps, handlers);

    assert.deepEqual(sent, [["rerun", "FX-3", [], false]]);
    assert.deepEqual([(asked[0] as { title: string }).title, (asked[0] as { confirmLabel: string }).confirmLabel], ["Continue FX-3", "Continue"]);
    assert.deepEqual(handled, ["rerun"]);
  });

  it("sends the steps picked on a done execution", async () => {
    const { deps, handlers, sent, asked } = fakes({ chosen: { steps: ["plan"], how: ["continue"] } });

    await rerunExecution(view("done", [step("plan", "done"), step("build", "done")]), labels, deps, handlers);

    assert.deepEqual(sent, [["rerun", "FX-3", ["plan"], false]]);
    assert.equal((asked[0] as { groups: { name: string }[] }).groups[0].name, "steps");
  });

  it("sends nothing when the window is cancelled", async () => {
    const { deps, handlers, sent, handled } = fakes({ chosen: null });

    const result = await rerunExecution(view("failed", [step("build", "cancelled")]), labels, deps, handlers);

    assert.deepEqual([sent, handled, result.problem], [[], [], null]);
  });

  it("passes a refusal on as the problem and does not tell the page it went through", async () => {
    const { deps, handlers, handled } = fakes({ rerun: { ok: false, error: "FX-3 was re-run as FX-4; use FX-4." } });

    const result = await rerunExecution(view("cancelled", [step("build", "cancelled")]), labels, deps, handlers);

    assert.equal(result.problem, "FX-3 was re-run as FX-4; use FX-4.");
    assert.deepEqual(handled, []);
  });

  it("only tells a person who would be refused (a deleted step), without a window to confirm or anything sent", async () => {
    const { deps, handlers, sent, asked, told } = fakes();

    await rerunExecution(view("failed", [step("plan", "deleted")]), labels, deps, handlers);

    assert.deepEqual([sent, asked, told.length], [[], [], 1]);
    assert.match(told[0], /was deleted, so FX-3 can't carry on/);
  });
});

describe("Re-run of an execution", () => {
  it("asks first, and for a running one confirms the cancel by sending cancelRunning", async () => {
    const { deps, handlers, sent, asked, handled } = fakes();

    const result = await startExecutionOver(view("running", [step("plan", "in-progress")]), labels, deps, handlers);

    assert.deepEqual(sent, [["startOver", "FX-3", true]]);
    assert.equal((asked[0] as { isDanger: boolean }).isDanger, true);
    assert.deepEqual([result.executionId, handled], ["FX-9", ["started FX-9"]]);
  });

  it("does not ask to cancel a finished execution", async () => {
    const { deps, handlers, sent } = fakes();

    await startExecutionOver(view("done", [step("plan", "done")]), labels, deps, handlers);

    assert.deepEqual(sent, [["startOver", "FX-3", false]]);
  });

  it("sends nothing when the window is cancelled", async () => {
    const { deps, handlers, sent, handled } = fakes({ confirmed: false });

    await startExecutionOver(view("done", [step("plan", "done")]), labels, deps, handlers);

    assert.deepEqual([sent, handled], [[], []]);
  });

  it("shows the warnings, one per line, before the new execution is opened", async () => {
    const { deps, handlers, told, handled } = fakes({ warnings: ["The runner didn't stop XT-1.", "The runner didn't stop XT-2."] });

    await startExecutionOver(view("running", [step("plan", "in-progress")]), labels, deps, handlers);

    assert.deepEqual(told, ["The runner didn't stop XT-1.\nThe runner didn't stop XT-2."]);
    assert.deepEqual(handled, ["started FX-9"]);
  });

  it("passes a refusal on as the problem and opens nothing", async () => {
    const { deps, handlers, handled, told } = fakes({ startOver: { ok: false, error: "FX-3 was re-run as FX-4; use FX-4." } });

    const result = await startExecutionOver(view("done", [step("plan", "done")]), labels, deps, handlers);

    assert.deepEqual([result.problem, handled, told], ["FX-3 was re-run as FX-4; use FX-4.", [], []]);
  });
});

describe("Cancel of an execution", () => {
  it("asks first, then cancels and shows the execution as it is now", async () => {
    const { deps, handlers, sent, asked, handled, told } = fakes();

    const result = await cancelExecution(view("running", [step("plan", "in-progress")]), deps, handlers);

    assert.deepEqual(sent, [["cancel", "FX-3"]]);
    assert.equal((asked[0] as { title: string }).title, "Cancel execution FX-3?");
    assert.deepEqual([result, handled, told], [{ problem: null, executionId: null }, ["cancelled"], []]);
  });

  it("sends nothing when the window is cancelled", async () => {
    const { deps, handlers, sent, handled } = fakes({ confirmed: false });

    await cancelExecution(view("running", [step("plan", "in-progress")]), deps, handlers);

    assert.deepEqual([sent, handled], [[], []]);
  });

  it("tells a run that did not stop, one line each, since it still costs money", async () => {
    const { deps, handlers, told, handled } = fakes({ warnings: ["XT-1 run was told to stop but is still working.", "XT-2 was not stopped."] });

    await cancelExecution(view("running", [step("plan", "in-progress")]), deps, handlers);

    assert.deepEqual(told, ["XT-1 run was told to stop but is still working.\nXT-2 was not stopped."]);
    assert.deepEqual(handled, ["cancelled"]);
  });

  it("passes a refusal on as the problem", async () => {
    const { deps, handlers, handled } = fakes({ cancel: { ok: false, error: "Execution FX-3 is already done." } });

    const result = await cancelExecution(view("done", [step("plan", "done")]), deps, handlers);

    assert.deepEqual([result.problem, handled], ["Execution FX-3 is already done.", []]);
  });
});
