import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { JsonlUsageStore, PriceBook } from "@agenttools/usage";
import { AgentRunSession } from "../AgentRunSession";
import { depsOf, fakeConfig, fakeDb } from "../limits/fakes";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { AgentRunInput } from "../models/AgentRunInput";
import { FRESH_START_NOTE } from "./freshStartNote";
import type { ConversationPlan } from "./models/ConversationPlan";

const INFO = { stage: "better-review", pbiId: null, itemId: "CR-1-001", labels: {}, model: { provider: "anthropic", model: "m" }, promptVersion: "v1" } as unknown as AgentRunInfo;
const INPUT = { firstMessage: "<task>Review PR 1</task>" } as AgentRunInput;
const UNREADABLE = { toolCalls: async () => { throw new Error("the conversation file is gone"); } } as never;

async function openingOf(plan: ConversationPlan, conversations: unknown): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "fresh-start-"));

  try {
    const deps = depsOf({ db: fakeDb().db, config: fakeConfig().config, usageStore: new JsonlUsageStore(folder), prices: new PriceBook() });
    const session = Reflect.construct(AgentRunSession, [deps, 9, INFO, plan]) as AgentRunSession;
    const opening = await (session as unknown as { opening(conversations: unknown, input: AgentRunInput, info: AgentRunInfo): Promise<{ firstMessage: string }> }).opening(conversations, INPUT, INFO);

    return opening.firstMessage;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

describe("a run that starts fresh after one that stopped", () => {
  it("is told that nothing the last run staged was saved when the plan could not continue it", async () => {
    const message = await openingOf({ id: "c1", continues: null, skipped: "the prompt changed (v8 -> v9)", droppedStaged: true }, null);

    assert.equal(message, ["<fresh-start>", FRESH_START_NOTE, "</fresh-start>", "", "<task>Review PR 1</task>"].join("\n"));
  });

  it("is told so when the earlier conversation could not be read after all", async () => {
    const previous = { id: 8, conversationId: "c0", commitCompletedAt: null, startedAt: new Date(), outputs: null, commitStartedAt: null };
    const message = await openingOf({ id: "c1", continues: previous as never, skipped: null }, UNREADABLE);

    assert.ok(message.startsWith("<fresh-start>"));
    assert.ok(message.endsWith("<task>Review PR 1</task>"));
  });

  it("is not told when the earlier run committed what it staged, on a Re-run, or on a first run", async () => {
    const committed = { id: 8, conversationId: "c0", commitCompletedAt: new Date(), startedAt: new Date(), outputs: null, commitStartedAt: new Date() };

    assert.equal(await openingOf({ id: "c1", continues: committed as never, skipped: null }, UNREADABLE), INPUT.firstMessage);
    assert.equal(await openingOf({ id: "c1", continues: null, skipped: "Re-run was chosen" }, null), INPUT.firstMessage);
    assert.equal(await openingOf({ id: "c1", continues: null, skipped: null }, null), INPUT.firstMessage);
  });
});
