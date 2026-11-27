import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { UserAction } from "../models/UserAction";
import type { UserActionList } from "../models/UserActionList";
import type { VaultUserActions } from "../models/VaultUserActions";
import { ACTIONS } from "./actionRegistry";
import { listUserActionsAction } from "./listUserActionsAction";
import { runAction } from "./runAction";

const DECLARES = { reads: ["pbi.read"], writes: ["pbi.update"], hosts: ["example.com"], secrets: ["api-key"] };

function userAction(changes: Partial<UserAction> = {}): UserAction {
  return { name: "echo", version: "1.2.0", buildKey: "build", description: "Echoes.", input: z.object({}), effect: "read", run: async () => ({ ok: true, value: null }), ...changes };
}

function contextLoading(answer: Outcome<VaultUserActions>, asked: [string, number][] = []): ActionContext {
  return { userActions: { within: async (vault: string, wait: number) => (asked.push([vault, wait]), answer) } } as unknown as ActionContext;
}

describe("actions_list", () => {
  it("is a read action", () => {
    assert.ok(ACTIONS.includes(listUserActionsAction));
    assert.equal(listUserActionsAction.effect, "read");
  });

  it("lists the vault's user actions with what they declare, a plain write named too, and the build errors", async () => {
    const asked: [string, number][] = [];
    const writer = userAction({ name: "sync", effect: undefined, needsPersonYes: true, declares: DECLARES });
    const errors = [{ name: "broken", error: "The folder has no action.json." }];

    const outcome = await runAction(listUserActionsAction, contextLoading({ ok: true, value: { actions: [writer], errors } }, asked), { vault: "work" });

    assert.deepEqual(asked, [["work", 5_000]]);
    assert.deepEqual(outcome, { ok: true, value: { actions: [{ name: "sync", version: "1.2.0", description: "Echoes.", effect: "write", declares: DECLARES, needsPersonYes: true }], errors } });
  });

  it("says that actions are still being built", async () => {
    const outcome = await runAction(listUserActionsAction, contextLoading({ ok: true, value: { actions: [userAction()], errors: [], stillBuilding: true } }), { vault: "work" });

    assert.ok(outcome.ok);
    assert.match((outcome.value as UserActionList).stillBuilding ?? "", /^Still building: .* List them again/);
    assert.equal((outcome.value as UserActionList).actions.length, 1);
  });

  it("gives a build error without the host's folders", async () => {
    const errors = [{ name: "broken", error: "EACCES: mkdir '/action-builds/acaa/.staging-1'" }];

    const outcome = await runAction(listUserActionsAction, contextLoading({ ok: true, value: { actions: [], errors } }), { vault: "work" });

    assert.deepEqual(outcome, { ok: true, value: { actions: [], errors: [{ name: "broken", error: "EACCES: mkdir '…'" }] } });
  });

  it("gives the vault's problem back", async () => {
    const problem = { ok: false as const, error: "gone isn't an active vault." };

    assert.deepEqual(await runAction(listUserActionsAction, contextLoading(problem), { vault: "gone" }), problem);
  });

  it("says so where the caller loads no user actions", async () => {
    const outcome = await runAction(listUserActionsAction, {} as ActionContext, { vault: "work" });

    assert.equal(outcome.ok, false);
  });
});

describe("the built-in actions", () => {
  it("declare nothing and need no person's yes, but the mail that leaves PowerLoom: they run inside it", () => {
    assert.deepEqual(ACTIONS.filter((action) => action.declares !== undefined).map((action) => action.name), []);
    assert.deepEqual(ACTIONS.filter((action) => action.needsPersonYes !== undefined).map((action) => action.name), ["problem.send"]);
  });
});
