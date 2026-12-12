import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addRegisterRecordAction } from "../actions/addRegisterRecordAction";
import { closeItemAction } from "../actions/closeItemAction";
import { runAgentAction } from "../actions/runAgentAction";
import { readTestCasesAction } from "../actions/readTestCasesAction";
import { closePbiAction } from "../actions/closePbiAction";
import { createPbiAction } from "../actions/createPbiAction";
import { ACTIONS } from "../actions/actionRegistry";
import type { Action } from "../models/Action";
import { ownedRecordsDb } from "../testing/ownedRecordsDb";
import { checkVaultAccess, isGlobal, isVaultScoped } from "./vaultAccessCheck";

const ACCESS = { session: "work", allowed: ["work", "personal"] };
const WHERE_TO_ALLOW = "A person allows more vaults in Configuration → Agents → Other vaults for chats.";
const UNSCOPED_BY_DESIGN = new Set([
  "ref.read",
  "pbi.read",
  "sql.query",
  "sql.describe",
  "sql.databases",
  "read_attachment",
  "operations.saveSettings",
  "vault.add",
  "problem.send",
]);
const DB = ownedRecordsDb({ "5": "personal", "6": "other", "Q-5-001": "personal", "Q-6-001": "other" });

function scoped(name: string): boolean {
  return isVaultScoped(ACTIONS.find((action) => action.name === name) as Action<unknown, unknown>);
}

describe("a chat call held to the chat's vaults", () => {
  it("works in the session's vault when it names none", async () => {
    const checked = await checkVaultAccess(DB, addRegisterRecordAction as Action<unknown, unknown>, { project: "pos" }, ACCESS);

    assert.deepEqual(checked, { ok: true, value: { project: "pos", vault: "work" } });
  });

  it("works in an allowed vault it names", async () => {
    const checked = await checkVaultAccess(DB, addRegisterRecordAction as Action<unknown, unknown>, { vault: "personal" }, ACCESS);

    assert.deepEqual(checked, { ok: true, value: { vault: "personal" } });
  });

  it("is refused in another vault, with the allowed vaults and where to allow more", async () => {
    const checked = await checkVaultAccess(DB, addRegisterRecordAction as Action<unknown, unknown>, { vault: "other" }, ACCESS);

    assert.deepEqual(checked, { ok: false, error: `This chat can't use vault other: it may use work, personal. ${WHERE_TO_ALLOW}` });
  });

  it("acts on a record by id only when an allowed vault owns it", async () => {
    const allowed = await checkVaultAccess(DB, closePbiAction as Action<unknown, unknown>, { adoId: 5 }, ACCESS);
    const foreign = await checkVaultAccess(DB, closePbiAction as Action<unknown, unknown>, { adoId: 6 }, ACCESS);
    const foreignItem = await checkVaultAccess(DB, closeItemAction as Action<unknown, unknown>, { itemId: "Q-6-001", adoId: null }, ACCESS);

    assert.deepEqual(allowed, { ok: true, value: { adoId: 5 } });
    assert.deepEqual(foreign, { ok: false, error: `PBI-6 isn't in a vault this chat may use (work, personal). ${WHERE_TO_ALLOW}` });
    assert.deepEqual(foreignItem, { ok: false, error: `Q-6-001 isn't in a vault this chat may use (work, personal). ${WHERE_TO_ALLOW}` });
  });

  it("leaves a child PBI's vault to its parent, whose vault must be allowed", async () => {
    const child = await checkVaultAccess(DB, createPbiAction as Action<unknown, unknown>, { title: "Child", parentId: 5 }, ACCESS);
    const foreignChild = await checkVaultAccess(DB, createPbiAction as Action<unknown, unknown>, { title: "Child", parentId: 6 }, ACCESS);
    const top = await checkVaultAccess(DB, createPbiAction as Action<unknown, unknown>, { title: "Top", parentId: null }, ACCESS);

    assert.deepEqual(child, { ok: true, value: { title: "Child", parentId: 5 } });
    assert.equal(foreignChild.ok, false);
    assert.deepEqual(top, { ok: true, value: { title: "Top", parentId: null, vault: "work" } });
  });

  it("covers the actions with a vault or a vault's record, and leaves what every vault shares alone", () => {
    assert.deepEqual(["register.add", "task.list", "settings.get", "item.close", "pbi.close", "review.answerComment", "flow.cancel", "schedule.tick", "chat.open"].filter((name) => !scoped(name)), []);
    assert.deepEqual(["agent.list", "skill.save", "status.get", "logs.read", "telemetry.logs", "deadletter.list", "vault.add", "operations.saveSettings"].filter(scoped), []);
  });

  it("holds agent.run to the vault of the task it names, and leaves it open without one", async () => {
    const own = await checkVaultAccess(DB, runAgentAction as Action<unknown, unknown>, { id: "planning", taskId: "Q-5-001" }, ACCESS);
    const foreign = await checkVaultAccess(DB, runAgentAction as Action<unknown, unknown>, { id: "planning", taskId: "Q-6-001" }, ACCESS);
    const all = await checkVaultAccess(DB, runAgentAction as Action<unknown, unknown>, { id: "planning" }, ACCESS);

    assert.equal(scoped("agent.run"), true);
    assert.deepEqual(own, { ok: true, value: { id: "planning", taskId: "Q-5-001" } });
    assert.deepEqual(foreign, { ok: false, error: `Q-6-001 isn't in a vault this chat may use (work, personal). ${WHERE_TO_ALLOW}` });
    assert.deepEqual(all, { ok: true, value: { id: "planning" } });
  });

  it("holds read_test_cases to the vault of the PBI it names", async () => {
    const own = await checkVaultAccess(DB, readTestCasesAction as Action<unknown, unknown>, { pbiId: 5 }, ACCESS);
    const foreign = await checkVaultAccess(DB, readTestCasesAction as Action<unknown, unknown>, { pbiId: 6 }, ACCESS);

    assert.deepEqual(own, { ok: true, value: { pbiId: 5 } });
    assert.equal(foreign.ok, false);
  });

  it("leaves every agent, skill and dead-letter action global by name except agent.run", () => {
    const shared = ACTIONS.filter((action) => /^(agent|skill|deadletter)\./.test(action.name));
    const held = shared.filter((action) => isVaultScoped(action as Action<unknown, unknown>)).map((action) => action.name);

    assert.equal(shared.length, 23);
    assert.deepEqual(held, ["agent.run"]);
  });

  it("leaves no registered action without a class: global by name, taking a vault, having targets, or unscoped by design", () => {
    const unclassified = ACTIONS.filter((action) => !isGlobal(action.name) && !isVaultScoped(action as Action<unknown, unknown>) && !UNSCOPED_BY_DESIGN.has(action.name));

    assert.deepEqual(unclassified.map((action) => action.name), []);
  });

  it("lists only registered actions as unscoped by design, none of them global or scoped", () => {
    const names = new Set(ACTIONS.map((action) => action.name));

    for (const name of UNSCOPED_BY_DESIGN) {
      assert.equal(names.has(name), true, name);
      assert.equal(isGlobal(name) || scoped(name), false, name);
    }
  });
});
