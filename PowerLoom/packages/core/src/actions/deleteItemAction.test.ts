import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { deleteItemAction } from "./deleteItemAction";
import { runAction } from "./runAction";

function contextOf(actor: string, data: unknown, deleted: string[]): ActionContext {
  const chain = { from: () => chain, where: async () => [{ data }] };
  const powerloom = { deleteItem: async (_adoId: number | null, itemId: string) => (deleted.push(itemId), { ok: true, value: itemId }) };

  return { actor, db: { select: () => chain }, powerloom } as unknown as ActionContext;
}

describe("item_delete", () => {
  it("never lets a chat or an agent delete a proposal that only a person may answer", async () => {
    for (const actor of ["chat:claude-code", "agent:planning"]) {
      const deleted: string[] = [];

      const result = await runAction(deleteItemAction, contextOf(actor, { fact: { project: "shop", claim: "A claim" } }, deleted), { adoId: 7, itemId: "Q-7-001" });

      assert.match(result.ok ? "" : result.error, /only a person can answer it/);
      assert.deepEqual(deleted, []);
    }
  });

  it("lets a person delete it, and a chat delete an ordinary item", async () => {
    const deleted: string[] = [];

    const person = await runAction(deleteItemAction, contextOf("human", { fact: {} }, deleted), { adoId: 7, itemId: "Q-7-001" });
    const chat = await runAction(deleteItemAction, contextOf("chat:claude-code", {}, deleted), { adoId: 7, itemId: "Q-7-002" });

    assert.deepEqual([person.ok, chat.ok], [true, true]);
    assert.deepEqual(deleted, ["Q-7-001", "Q-7-002"]);
  });
});
