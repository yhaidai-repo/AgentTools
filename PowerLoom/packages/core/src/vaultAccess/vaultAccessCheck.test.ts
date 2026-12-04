import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addRegisterRecordAction } from "../actions/addRegisterRecordAction";
import { closeItemAction } from "../actions/closeItemAction";
import { closePbiAction } from "../actions/closePbiAction";
import { createPbiAction } from "../actions/createPbiAction";
import { ACTIONS } from "../actions/actionRegistry";
import type { Action } from "../models/Action";
import { ownedRecordsDb } from "../testing/ownedRecordsDb";
import { checkVaultAccess, isVaultScoped } from "./vaultAccessCheck";

const ACCESS = { session: "work", allowed: ["work", "personal"] };
const WHERE_TO_ALLOW = "A person allows more vaults in Configuration → Agents → Other vaults for chats.";
const DB = ownedRecordsDb({ "5": "personal", "6": "other", "Q-6-001": "other" });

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
    assert.deepEqual(["agent.list", "agent.run", "skill.save", "status.get", "logs.read", "telemetry.logs", "deadletter.list", "vault.add", "operations.saveSettings"].filter(scoped), []);
  });
});
