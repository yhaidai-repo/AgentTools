import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement, type ReactNode } from "react";
import * as core from "@powerloom/core";
import { loadModule } from "../../../packages/ui/src/testing/moduleLoader";
import { BUG_FIELDS, PBI_FIELDS, SENT_FOR_FILLED_BUG, filledBugForm, newPbiUiPort, recordingPbiBackend, shownNewPbi } from "../../../packages/ui/src/testing/newPbiScreen";

class Redirect extends Error {}

const nothing = () => null;

function source(path: string, ports: Record<string, unknown>) {
  return loadModule(new URL(path, import.meta.url), ports);
}

function newPbiPage(react: unknown): () => ReactNode {
  const page = source("../app/pbis/new/page.tsx", {
    "@powerloom/core": { ...core, enabledRepos: async () => [{ name: "repo-one" }] }, "@powerloom/ui": newPbiUiPort(react),
    "@/components/Breadcrumbs": { Breadcrumbs: nothing }, "@/components/NoVault": { NoVault: nothing },
    "@/lib/currentVault": { currentVault: async () => "synthetic" }, "@/lib/db": { getDb: () => ({}) },
    "@/lib/agentConfig": { getAgentConfig: () => ({ list: async () => [] }) },
    "@/lib/newTaskModels": { newTaskModelPicker: () => undefined },
    "@/lib/taskTypes": { userTaskTypes: async () => ["research"], loadCustomTaskTypes: async () => [] },
    "./actions": { saveTaskAction: async () => null }, "../actions": { createPbiServerAction: async () => null },
  });

  return () => createElement(page.default);
}

describe("Management's New PBI", () => {
  it("shows the shared PBI and bug fields, the vault's repositories, and Cancel to the Backlog", async () => {
    const page = await shownNewPbi(newPbiPage);

    assert.deepEqual(page, { pbiFields: PBI_FIELDS, bugFields: BUG_FIELDS, repos: ["repo-one"], cancel: "/pbis" });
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
