import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement, type ReactNode } from "react";
import * as core from "@powerloom/core";
import { componentScreen, fieldNames, find, shown, textOf } from "../../../packages/ui/src/testing/componentScreen";
import { loadModule } from "../../../packages/ui/src/testing/moduleLoader";
import { BUG_FIELDS, PBI_FIELDS, SENT_FOR_FILLED_BUG, filledBugForm, newPbiUiPort, recordingPbiBackend, shownNewPbi } from "../../../packages/ui/src/testing/newPbiScreen";

class Redirect extends Error {}

const TWO_REPOS = [{ name: "repo-one" }, { name: "repo-two" }];
const nothing = () => null;

function source(path: string, ports: Record<string, unknown>) {
  return loadModule(new URL(path, import.meta.url), ports);
}

function newPbiPage(react: unknown, pagePath = "../app/pbis/new/page.tsx", repos = TWO_REPOS, ado = true): () => ReactNode {
  const page = source(pagePath, {
    "@powerloom/core": { ...core, enabledRepos: async () => repos, readScheduleZone: async () => "UTC", readVaultIntegrations: async () => ({ ado, github: false }) }, "@powerloom/ui": newPbiUiPort(react),
    "@/components/Breadcrumbs": { Breadcrumbs: nothing }, "@/components/NoVault": { NoVault: nothing },
    "@/lib/currentVault": { currentVault: async () => "synthetic" }, "@/lib/db": { getDb: () => ({}) },
    "@/lib/agentConfig": { getAgentConfig: () => ({ list: async () => [] }) },
    "@/lib/newTaskModels": { newTaskModelPicker: () => undefined },
    "@/lib/taskTypes": { userTaskTypes: async () => ["research"], loadCustomTaskTypes: async () => [] },
    "./actions": { saveTaskAction: async () => null }, "../actions": { createPbiServerAction: async () => null }, "../../pbis/actions": { searchParentPbisAction: async () => [] },
  });

  return () => createElement(page.default);
}

describe("Management's New PBI", () => {
  it("shows the shared PBI and bug fields, the vault's repositories, and Cancel to the Backlog", async () => {
    const page = await shownNewPbi(newPbiPage);

    assert.deepEqual(page, { pbiFields: PBI_FIELDS, bugFields: BUG_FIELDS, repos: ["repo-one", "repo-two"], cancel: "/pbis" });
  });

  it("is titled New item, crumbed from the Backlog and footed as Flow's, whichever Item is chosen", async () => {
    const screen = componentScreen();
    const element = newPbiPage(screen.reactPort);
    let nodes = await screen.render(element());

    for (const label of ["PBI", "Task"]) {
      find(nodes, "button", (button) => textOf(button) === label).props.onClick();
      nodes = await screen.render(element());

      assert.equal(textOf(find(nodes, "h1", () => true)), "New item");
      assert.equal(textOf(find(nodes, "nav", (node) => node.props["aria-label"] === "Breadcrumb")), "Backlog/New item");
    }

    find(nodes, "button", (button) => textOf(button) === "PBI").props.onClick();
    nodes = await screen.render(element());

    assert.equal(textOf(find(nodes, "span", (node) => node.props.className === "form-footer-note")), "Creates a PowerLoom PBI in synthetic · no Azure DevOps item");
  });

  it("says nothing of Azure DevOps in the footer of a vault without it", async () => {
    const screen = componentScreen();
    const nodes = await screen.render(newPbiPage(screen.reactPort, "../app/pbis/new/page.tsx", undefined, false)());

    assert.equal(textOf(find(nodes, "span", (node) => node.props.className === "form-footer-note")), "Creates a PowerLoom PBI in synthetic");
  });

  it("is opened on Task, crumbed from the Tasks page, by the Tasks page's New item", async () => {
    const screen = componentScreen();
    const nodes = await screen.render(newPbiPage(screen.reactPort, "../app/tasks/new/page.tsx")());

    assert.equal(textOf(find(nodes, "h1", () => true)), "New item");
    assert.equal(textOf(find(nodes, "nav", (node) => node.props["aria-label"] === "Breadcrumb")), "Tasks/New item");
    assert.ok(fieldNames(nodes).includes("cron"));
    assert.equal(fieldNames(nodes).includes("parentId"), false);
  });

  it("chooses the vault's only enabled repository on the PBI form and on the task form", async () => {
    const screen = componentScreen();
    const element = newPbiPage(screen.reactPort, "../app/pbis/new/page.tsx", [{ name: "repo-one" }]);
    const pbi = await screen.render(element());

    find(pbi, "button", (button) => textOf(button) === "Task").props.onClick();

    const task = await screen.render(element());

    assert.deepEqual(shown(pbi).filter((node) => node.props.name === "repo").map((node) => node.props.value), ["repo-one"]);
    assert.deepEqual(shown(task).filter((node) => node.props.name === "repos").map((node) => node.props.defaultChecked), [true]);
  });

  it("shows Approval and the Schedule presets on Task, and the PBI picker, with no Flow select", async () => {
    const screen = componentScreen();
    const element = newPbiPage(screen.reactPort);

    find(await screen.render(element()), "button", (button) => textOf(button) === "Task").props.onClick();

    const task = await screen.render(element());

    assert.deepEqual(fieldNames(task).filter((name) => ["approval", "cron"].includes(name)), ["cron", "approval"]);
    assert.equal(shown(task).some((node) => node.tag === "select" && textOf(node).includes("No flow")), false);
    assert.ok(shown(task).some((node) => node.tag === "select" && textOf(node).includes("Weekdays")));
  });

  it("saves the type, priority, repos and parent, and opens the PBI", async () => {
    const backend = recordingPbiBackend();
    const actions = source("../app/pbis/actions.ts", {
      "@powerloom/core": core, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect(href: string) { throw new Redirect(href); } },
      "@/lib/actionContext": { webActionContext: backend.context, runWebAction: nothing }, "@/lib/currentVault": { requireVault: async () => "synthetic" },
      "@/lib/db": { getDb: () => ({}) }, "@/lib/powerloom": {}, "@/lib/formFields": core, "@/lib/messageResult": {},
    });

    await assert.rejects(actions.createPbiServerAction(null, filledBugForm()), { message: "/pbis/9" });
    assert.deepEqual(backend.sent(), SENT_FOR_FILLED_BUG);
  });
});
