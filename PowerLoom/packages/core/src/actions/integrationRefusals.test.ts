import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionContext } from "../models/ActionContext";
import { addReviewAction } from "./addReviewAction";
import { importNowAction } from "./importNowAction";
import { syncPbisAction } from "./syncPbisAction";

const ADO = { enabled: true, orgUrl: "https://dev.azure.com/org", project: "proj", team: "team", user: "me@example.com", pat: "token" };

// A vault's saved Azure DevOps settings (none: the vault never saved them) and the calls that reached PowerLoom.
function contextOf(ado: unknown): { context: ActionContext; reached: string[] } {
  const reached: string[] = [];
  const db = { select: () => ({ from: () => ({ where: async () => (ado === undefined ? [] : [{ value: ado }]) }) }) } as unknown as PowerLoomDb;
  const powerloom = {
    addReview: async () => (reached.push("addReview"), { ok: true, value: { prId: 1 } }),
    syncAdo: async () => (reached.push("syncAdo"), { ok: true, value: undefined }),
  };

  return { context: { db, powerloom } as unknown as ActionContext, reached };
}

const REFUSAL = { ok: false, error: "Azure DevOps isn't connected in vault demo." };

describe("the commands that need a vault's Azure DevOps", () => {
  it("refuse with one plain sentence, and reach nothing, in a vault without it", async () => {
    const { context, reached } = contextOf(undefined);

    assert.deepEqual(await addReviewAction.run(context, { vault: "demo", repo: "api", branch: "feature/1-x", targetBranch: null, pbi: null }), REFUSAL);
    assert.deepEqual(await importNowAction.run(context, { vault: "demo" }), REFUSAL);
    assert.deepEqual(await syncPbisAction.run(context, { vault: "demo", pbi: null }), REFUSAL);
    assert.deepEqual(reached, []);
  });

  it("refuse the same way while its integration is switched off", async () => {
    const { context, reached } = contextOf({ ...ADO, enabled: false });

    assert.deepEqual(await importNowAction.run(context, { vault: "demo" }), REFUSAL);
    assert.deepEqual(reached, []);
  });

  it("run as before in a vault that has it", async () => {
    const { context, reached } = contextOf(ADO);

    assert.equal((await addReviewAction.run(context, { vault: "work", repo: "api", branch: "feature/1-x", targetBranch: null, pbi: null })).ok, true);
    assert.equal((await importNowAction.run(context, { vault: "work" })).ok, true);
    assert.deepEqual(reached, ["addReview", "syncAdo"]);
  });
});
