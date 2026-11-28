import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import { discardAllDeadLettersAction } from "./discardAllDeadLettersAction";

describe("deadletter.discardAll", () => {
  it("is destructive, so its description sends the caller to confirm the count first", () => {
    assert.equal(discardAllDeadLettersAction.effect, "destructive");
    assert.match(discardAllDeadLettersAction.description, /Confirm with the user first, naming how many/);
  });

  it("answers how many dead letters PowerLoom removed", async () => {
    const context = { powerloom: { discardAllDeadLetters: async () => ({ ok: true, value: 6576 }) } } as unknown as ActionContext;

    assert.deepEqual(await discardAllDeadLettersAction.run(context, {}), { ok: true, value: { count: 6576 } });
  });

  it("passes PowerLoom's refusal on", async () => {
    const context = { powerloom: { discardAllDeadLetters: async () => ({ ok: false, error: "PowerLoom is down" }) } } as unknown as ActionContext;

    assert.deepEqual(await discardAllDeadLettersAction.run(context, {}), { ok: false, error: "PowerLoom is down" });
  });
});
