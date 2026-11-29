import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement, type ReactNode } from "react";
import * as core from "@powerloom/core";
import { componentScreen, find, textOf } from "../../../packages/ui/src/testing/componentScreen";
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

// New item on its PBI choice. `address` is its query, which the Flow select changes through the router; `runs` keeps the
// flow each created task was to run.
function newItemPage(react: unknown, address: Record<string, string> = { item: "pbi" }, pushed: string[] = [], runs: string[] = []): () => ReactNode {
  const ui = newPbiUiPort(react);
  const newTask = source("./newTask.ts", {});
  const select = source("../components/NewTaskFlowSelect.tsx", {
    react, "next/navigation": { useRouter: () => ({ push: (href: string) => pushed.push(href) }) }, "@powerloom/ui": ui, "@/lib/newTask": newTask,
  });
  const page = source("../app/tasks/new/page.tsx", {
    "@powerloom/ui": ui, "next/navigation": { notFound() { throw new Error("not found"); } },
    "@powerloom/core": { ...core, enabledRepos: async () => [{ name: "repo-one" }] },
    "@/components/NewItemChoice": { NewItemChoice: nothing }, "@/components/NewTaskFlowSelect": select,
    "@/components/NoVault": { NoVault: nothing }, "@/lib/currentVault": { currentVault: async () => "synthetic" },
    "@/lib/agents": { loadAgentPalette: async () => ({ agents: [], agentModels: {} }) },
    "@/lib/configUrl": { configUrl: () => "http://config" }, "@/lib/db": { getDb: () => ({}) },
    "@/lib/flows": { listFlows: async () => FLOWS },
    "@/lib/newTask": newTask,
    "./actions": { createTaskServerAction: async () => runs.push("no flow"), createTaskAndRunAction: async (flowId: string) => runs.push(flowId) },
    "./pbiActions": { createPbiServerAction: async () => null },
  });

  return () => createElement(page.default, { searchParams: Promise.resolve({ ...address }) });
}

async function openedFor(flowId: string) {
  const screen = componentScreen();
  const address = { item: "pbi", flow: flowId };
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

    assert.deepEqual(page.pushed, ["/tasks/new?item=pbi&flow=FL-2"]);
    assert.equal(page.chosen(), "FL-2");
    assert.deepEqual(page.runs, ["FL-2"]);
  });
});
