import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Action, ActionAgentRun, ActionContext, ActionImage } from "@powerloom/core";
import { z } from "zod";
import { createActionTool } from "./actionTool";

type Answer = { text: string; images?: ActionImage[] };

const SHOT: ActionImage = { data: "iVBORw0KGgo=", mimeType: "image/png" };

const PICTURE: Action<{ page: string; vault: string }, Answer> = {
  name: "test.picture",
  effect: "read",
  description: "Pictures a page.",
  input: z.object({ page: z.string().min(1), vault: z.string().min(1) }),
  showsImages: true,
  run: async (_context, { page }) => ({ ok: true, value: page === "blank" ? { text: "Nothing to see." } : { text: `Pictured ${page}.`, images: [SHOT] } }),
};

const chat = { actor: "chat:test" } as ActionContext;
const inRun = { actor: "agent", run: { runId: 41 } as ActionAgentRun } as ActionContext;

function keysSeen(context: ActionContext, keys: (string | undefined)[]) {
  const keyed: Action<Record<string, never>, string> = { name: "test.key", description: "Notes its key.", input: z.object({}), run: async ({ idempotencyKey }) => (keys.push(idempotencyKey), { ok: true, value: "noted" }) };

  return createActionTool("test_key", keyed, context);
}

describe("an action's tool", () => {
  it("shows the agent the action's images beside its text", async () => {
    const tool = createActionTool("test_picture", PICTURE, chat, { vault: "work" });

    assert.deepEqual(await tool.handler({ page: "home" }), { text: "Pictured home.", images: [SHOT] });
    assert.deepEqual(await tool.handler({ page: "blank" }), { text: "Nothing to see." });
    assert.deepEqual(tool.annotations, { readOnly: true });
  });

  it("keeps the images out of an answer that comes as JSON", async () => {
    const counting: Action<Record<string, never>, { count: number; images: ActionImage[] }> = { name: "test.count", description: "Counts.", input: z.object({}), showsImages: true, run: async () => ({ ok: true, value: { count: 1, images: [SHOT] } }) };

    assert.deepEqual(await createActionTool("test_count", counting, chat).handler({}), { text: JSON.stringify({ count: 1 }, null, 2), images: [SHOT] });
  });

  it("leaves an answer's images as data for an action that doesn't show them", async () => {
    const result = await createActionTool("test_picture", { ...PICTURE, showsImages: false }, chat, { vault: "work" }).handler({ page: "home" });

    assert.deepEqual(result, { text: "Pictured home." });
  });

  it("answers as text when an action that shows images answers with no object", async () => {
    const answering = (value: unknown) => createActionTool("test_none", { name: "test.none", description: "Answers.", input: z.object({}), showsImages: true, run: async () => ({ ok: true, value }) }, chat);

    assert.deepEqual(await answering(null).handler({}), { text: "null" });
    assert.deepEqual(await answering("done").handler({}), { text: JSON.stringify("done") });
  });

  it("is verbatim only for an action that says so", () => {
    const plain = createActionTool("test_picture", PICTURE, chat);
    const verbatim = createActionTool("test_picture", { ...PICTURE, verbatim: true }, chat);

    assert.deepEqual([plain.verbatim, verbatim.verbatim], [undefined, true]);
  });

  it("restores what an earlier call left, from its input with the fixed ones, without running the action", () => {
    const restored: unknown[] = [];
    const remembering: typeof PICTURE = { ...PICTURE, restore: (context, input, output) => void restored.push([context.run?.runId, input, output]), run: async () => assert.fail("a restore runs nothing") };
    const tool = createActionTool("test_picture", remembering, inRun, { vault: "work" });

    tool.restore!({ page: "home" }, "Pictured home.");
    tool.restore!({ page: "" }, "refused today");

    assert.deepEqual(restored, [[41, { page: "home", vault: "work" }, "Pictured home."]]);
  });

  it("has nothing to restore for an action that keeps nothing, and is never replayed", () => {
    const tool = createActionTool("test_picture", PICTURE, inRun);

    assert.deepEqual([tool.restore, tool.replayOnResume], [undefined, undefined]);
  });

  it("keys a call in a run by the run and the call, and none outside a run", async () => {
    const keys: (string | undefined)[] = [];

    await keysSeen(inRun, keys).handler({}, { callId: "toolu_1", progress: () => {} });
    await keysSeen(chat, keys).handler({}, { callId: "toolu_2", progress: () => {} });

    assert.deepEqual(keys, ["41:toolu_1", undefined]);
  });
});
