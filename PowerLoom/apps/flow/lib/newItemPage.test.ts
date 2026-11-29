import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement, type ReactNode } from "react";
import * as core from "@powerloom/core";
import { componentScreen, fieldNames, find, shown, textOf } from "../../../packages/ui/src/testing/componentScreen";
import { loadModule } from "../../../packages/ui/src/testing/moduleLoader";
import { BUG_FIELDS, PBI_FIELDS, SENT_FOR_FILLED_BUG, filledBugForm, newPbiUiPort, recordingPbiBackend, shownNewPbi } from "../../../packages/ui/src/testing/newPbiScreen";

class Redirect extends Error {}

const nothing = () => null;

function source(path: string, ports: Record<string, unknown>) {
  return loadModule(new URL(path, import.meta.url), ports);
}

function oneAgentFlow(id: string, kind: string) {
  return { id, name: id, definition: { nodes: [{ id: "step", type: "agent", agent: kind, kind, title: kind, runs: 1, position: { x: 0, y: 0 } }], edges: [] } };
}

const FLOWS = [oneAgentFlow("FL-1", "planning"), oneAgentFlow("FL-2", "research")];

// New item. `address` is its query, which the Flow select changes through the router; `runs` keeps the
// flow each created task was to run.
function newItemPage(react: unknown, address: Record<string, string> = {}, pushed: string[] = [], runs: string[] = []): () => ReactNode {
  const ui = newPbiUiPort(react);
  const newTask = source("./newTask.ts", {});
  const select = source("../components/NewTaskFlowSelect.tsx", {
    react, "next/navigation": { useRouter: () => ({ push: (href: string) => pushed.push(href) }) }, "@powerloom/ui": ui, "@/lib/newTask": newTask,
  });
  const page = source("../app/tasks/new/page.tsx", {
    "@powerloom/ui": ui, "next/navigation": { notFound() { throw new Error("not found"); } },
    "@powerloom/core": { ...core, enabledRepos: async () => [{ name: "repo-one" }] },
    "@/components/NewTaskFlowSelect": select,
    "@/components/NoVault": { NoVault: nothing }, "@/lib/currentVault": { currentVault: async () => "synthetic" },
    "@/lib/agents": { loadAgentPalette: async () => ({ agents: [], agentModels: {} }) },
    "@/lib/configUrl": { configUrl: () => "http://config" }, "@/lib/db": { getDb: () => ({}) },
    "@/lib/flows": { listFlows: async () => FLOWS },
    "@/lib/newTask": newTask,
    "./actions": { createTaskServerAction: async () => runs.push("no flow"), createTaskAndRunAction: async (flowId: string) => runs.push(flowId) },
    "./pbiActions": { createPbiServerAction: async () => null, searchParentPbisAction: async () => [] },
  });

  return () => createElement(page.default, { searchParams: Promise.resolve({ ...address }) });
}

async function openedFor(flowId: string) {
  const screen = componentScreen();
  const address = { flow: flowId };
  const pushed: string[] = [];
  const runs: string[] = [];
  const element = newItemPage(screen.reactPort, address, pushed, runs);
  let nodes = await screen.render(element());
  const flowSelect = () => find(nodes, "select", (select) => select.props.name === undefined);

  return {
    pushed,
    runs,
    chosen: () => flowSelect().props.value,
    async press(...labels: string[]) {
      for (const label of labels) {
        find(nodes, "button", (button) => textOf(button) === label).props.onClick();
        nodes = await screen.render(element());
      }
    },
    // What the router does with the select's push: the same page, with the new query.
    async pick(next: string) {
      flowSelect().props.onChange({ target: { value: next } });
      address.flow = next;
      nodes = await screen.render(element());
    },
    async createTask() {
      await find(nodes, "form", () => true).props.action(null, new FormData());
    },
  };
}

describe("Flow's New item PBI form", () => {
  it("shows the shared PBI and bug fields, the vault's repositories, and Cancel to the tasks", async () => {
    const page = await shownNewPbi((react) => newItemPage(react));

    assert.deepEqual(page, { pbiFields: PBI_FIELDS, bugFields: BUG_FIELDS, repos: ["repo-one"], cancel: "/tasks" });
  });

  it("is not found for a flow the vault does not have", async () => {
    await assert.rejects(openedFor("FL-9"), { message: "not found" });
  });

  it("saves the type, priority, repos and parent, and opens the PBI", async () => {
    const backend = recordingPbiBackend();
    const actions = source("../app/tasks/new/pbiActions.ts", {
      "@powerloom/core": core, "next/navigation": { redirect(href: string) { throw new Redirect(href); } },
      "@/lib/actionContext": { flowActionContext: backend.context }, "@/lib/currentVault": { requireVault: async () => "synthetic" },
      "@/lib/webUrl": { pbiUrl: (adoId: number) => `/pbis/${adoId}` },
    });

    await assert.rejects(actions.createPbiServerAction(null, filledBugForm()), { message: "/pbis/9" });
    assert.deepEqual(backend.sent(), SENT_FOR_FILLED_BUG);
  });
});

describe("Flow's task form", () => {
  it("opens on Task for a flow, with no Approval since the flow sets it, and no Schedule field: one line points to the flow's Schedule trigger instead", async () => {
    const screen = componentScreen();
    const nodes = await screen.render(newItemPage(screen.reactPort, { flow: "FL-1" })());
    const names = fieldNames(nodes);
    const note = find(nodes, "a", (link) => textOf(link) === "To run this flow on a timetable, set its Schedule trigger.");

    assert.ok(!names.includes("cron"));
    assert.ok(!names.includes("approval"));
    assert.equal(note.props.href, "/?flow=FL-1");
    assert.deepEqual(names.slice(0, 3), ["title", "description", "type"]);
  });

  it("opens on the PBI form without a flow, and has the Schedule field on Task", async () => {
    const screen = componentScreen();
    const element = newItemPage(screen.reactPort);
    const pbi = await screen.render(element());

    find(pbi, "button", (button) => textOf(button) === "Task").props.onClick();

    const task = await screen.render(element());

    assert.deepEqual(fieldNames(pbi), PBI_FIELDS);
    assert.ok(fieldNames(task).includes("cron"));
    assert.equal(shown(task).some((node) => textOf(node).includes("Schedule trigger")), false);
  });

  it("has no second Task or PBI switch above the form: the Item pills alone choose", async () => {
    const screen = componentScreen();
    const nodes = await screen.render(newItemPage(screen.reactPort, { flow: "FL-1" })());

    assert.deepEqual(shown(nodes).filter((node) => node.props["aria-label"] === "New item"), []);
  });
});

describe("Flow's New task action", () => {
  function taskActions() {
    const saved: unknown[] = [];
    const created: string[] = [];
    const powerloom = { saveSchedule: async (input: { name: string; cron: string }) => (saved.push(input), { ok: true, value: { id: 4, name: input.name, cron: input.cron, enabled: true } }) };
    const saveFlowSchedule = source("./saveFlowSchedule.ts", {
      "@powerloom/core": core, "./actionContext": { runFlowAction: (action: core.Action<unknown, unknown>, input: unknown) => core.runAction(action, { powerloom, actor: "human" } as never, input) }, "./currentVault": { requireVault: async () => "synthetic" },
    });
    const actions = source("../app/tasks/new/actions.ts", {
      "@powerloom/core": core, "next/navigation": { redirect(href: string) { throw new Redirect(href); } },
      "@/app/actions": { runFlowServerAction: async () => null }, "@/lib/actionContext": { flowActionContext: () => ({}), runFlowAction: async () => ({ ok: true, value: { taskId: null } }) },
      "@/lib/createAndRun": { createAndRun: async () => created.push("run"), createTaskWithFiles: async () => created.push("task") },
      "@/lib/currentVault": { requireVault: async () => "synthetic" }, "@/lib/saveFlowSchedule": saveFlowSchedule,
      "@/lib/webUrl": { executionUrl: () => "/x", taskUrl: () => "/t" },
    });

    return { actions, saved, created };
  }

  function scheduleForm(): FormData {
    const form = new FormData();

    for (const [name, value] of [["title", "Weekly plan"], ["description", "Plan it"], ["type", "planning"], ["cron", "0 7 * * 1"], ["enabled", "on"]]) {
      form.append(name, value);
    }

    return form;
  }

  const SAVED_SCHEDULE = { id: null, name: "Weekly plan", vault: "synthetic", cron: "0 7 * * 1", enabled: true, taskType: "planning", description: "Plan it", pbi: null, repos: [] };

  it("saves the schedule as Management does without a flow, creating and running nothing", async () => {
    const { actions, saved, created } = taskActions();

    const withoutFlow = await actions.createTaskServerAction(null, scheduleForm());

    assert.deepEqual(JSON.parse(JSON.stringify(saved)), [SAVED_SCHEDULE]);
    assert.deepEqual([withoutFlow.ok, withoutFlow.message], [true, "Schedule Weekly plan saved (0 7 * * 1)."]);
    assert.equal(withoutFlow.values.cron, "0 7 * * 1");
    assert.deepEqual(created, []);
  });

  it("saves no task schedule for a flow, even for a posted cron: the flow's own Schedule trigger is where that is set", async () => {
    const { actions, saved, created } = taskActions();

    await actions.createTaskAndRunAction("FL-1", null, scheduleForm());

    assert.deepEqual(saved, []);
    assert.deepEqual(created, ["run"]);
  });

  it("shows what the backend refused in the schedule, keeping what was typed", async () => {
    const { actions } = taskActions();
    const form = scheduleForm();

    form.set("cron", " ");
    form.set("scheduleId", "7");

    const refused = await actions.createTaskServerAction(null, form);

    assert.equal(refused.ok, false);
    assert.equal(refused.values.title, "Weekly plan");
  });
});

describe("Flow's flow choice on the PBI form", () => {
  it("is on the task form Task opens, which creates and runs for it", async () => {
    const page = await openedFor("FL-1");

    await page.press("Bug", "Task");
    await page.createTask();

    assert.equal(page.chosen(), "FL-1");
    assert.deepEqual(page.runs, ["FL-1"]);
  });

  it("stays while the pills switch between Task, Bug and PBI", async () => {
    const page = await openedFor("FL-2");

    await page.press("Task", "Bug", "PBI", "Task");
    await page.createTask();

    assert.equal(page.chosen(), "FL-2");
    assert.deepEqual(page.runs, ["FL-2"]);
    assert.deepEqual(page.pushed, []);
  });

  it("changes on the PBI choice's own address, and a later Bug keeps the new one", async () => {
    const page = await openedFor("FL-1");

    await page.press("Task");
    await page.pick("FL-2");
    await page.press("Bug", "Task");
    await page.createTask();

    assert.deepEqual(page.pushed, ["/tasks/new?flow=FL-2"]);
    assert.equal(page.chosen(), "FL-2");
    assert.deepEqual(page.runs, ["FL-2"]);
  });
});
