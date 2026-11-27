import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_RECHECK_DAYS } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { createProposeFactTool, PROPOSE_FACT_TOOL } from "./proposeFactTool";

type ItemRow = typeof localItem.$inferSelect;

const pbiTask = { id: "TT-7-001", vault: "work", pbiId: 7 } as unknown as ItemRow;
const plainTask = { id: "TT-001", vault: "work", pbiId: null } as unknown as ItemRow;
const input = { project: "shop", claim: "Orders are archived after 30 days", checked_in: "OrderArchiver.Run", recheck_days: 30 };

function answering(status: number, body: unknown, sent: { url: string; body: Record<string, unknown> }[]): typeof fetch {
  return (async (url: string, options: RequestInit) => {
    sent.push({ url, body: JSON.parse(options.body as string) });

    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

async function withFetch<T>(fetcher: typeof fetch, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;

  globalThis.fetch = fetcher;

  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

describe("fact_propose", () => {
  it("is every agent's tool and proposes: it asks PowerLoom, which asks the user, and says nothing is recorded yet", async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const tool = createProposeFactTool("http://powerloom:8080", pbiTask, 5);

    const result = await withFetch(answering(200, { itemId: "Q-7-001", existing: false }, sent), () => tool.handler(input));

    assert.equal(tool.name, PROPOSE_FACT_TOOL);
    assert.equal(result.isError, undefined);
    assert.match(result.text, /^Proposed as Q-7-001 for the user to decide: fact, known issue, open question or reject\. Nothing is recorded until they choose\./);
    assert.deepEqual(sent, [{
      url: "http://powerloom:8080/api/vaults/work/fact-proposals",
      body: { project: "shop", claim: "Orders are archived after 30 days", checkedIn: "OrderArchiver.Run", recheckDays: 30, context: { pbiId: 7, taskId: "TT-7-001" }, runId: 5 },
    }]);
  });

  it("names the task only for a task without a PBI, and sends no period it was not given", async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const tool = createProposeFactTool("http://powerloom:8080", plainTask, 6);

    await withFetch(answering(200, { itemId: "Q-001", existing: false }, sent), () => tool.handler({ project: "shop", claim: "A claim" }));

    assert.deepEqual(sent[0].body, { project: "shop", claim: "A claim", context: { taskId: "TT-001" }, runId: 6 });
  });

  it("says when the same proposal is still waiting, so a replayed call asks nothing twice", async () => {
    const result = await withFetch(answering(200, { itemId: "Q-7-001", existing: true }, []), () => createProposeFactTool("http://powerloom:8080", pbiTask, 5).handler(input));

    assert.equal(result.text, "Already proposed, waiting for the user: Q-7-001.");
  });

  it("gives the agent PowerLoom's reason when it refuses, to fix and propose again", async () => {
    const result = await withFetch(answering(400, { detail: "claim is one short line (at most 300 characters) that is no heading." }, []), () => createProposeFactTool("http://powerloom:8080", pbiTask, 5).handler(input));

    assert.deepEqual([result.isError, result.text], [true, "Not proposed: claim is one short line (at most 300 characters) that is no heading."]);
  });

  it("refuses a claim over several lines before asking anything", () => {
    const shape = createProposeFactTool("http://powerloom:8080", pbiTask, 5).input as Record<string, { safeParse(value: unknown): { success: boolean } }>;

    assert.equal(shape.claim.safeParse("two\nlines").success, false);
    assert.equal(shape.recheck_days.safeParse(0).success, false);
  });

  it("bounds the period by the one maximum and names the tool agents have to check the register first", () => {
    const tool = createProposeFactTool("http://powerloom:8080", pbiTask, 5);
    const shape = tool.input as Record<string, { safeParse(value: unknown): { success: boolean } }>;

    assert.deepEqual([shape.recheck_days.safeParse(MAX_RECHECK_DAYS).success, shape.recheck_days.safeParse(MAX_RECHECK_DAYS + 1).success], [true, false]);
    assert.match(tool.description, /with read_doc/);
    assert.match(tool.description, /vault_registers where you have it/);
  });

  it("tells the agent that the user decides and not to propose a guess", () => {
    const { description } = createProposeFactTool("http://powerloom:8080", pbiTask, 5);

    assert.match(description, /user confirms it/);
    assert.match(description, /never a guess or a task/);
  });

  it("tells the agent a defect, bug or risk is not a fact but a known-issue proposal", () => {
    const { description } = createProposeFactTool("http://powerloom:8080", pbiTask, 5);

    assert.match(description, /defect, bug or risk you found is not a fact/);
    assert.match(description, /kind known-issue/);
    assert.match(description, /kind open-question/);
  });

  it("sends the kind it recommends, and none when it was not given, so PowerLoom proposes a fact", async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const tool = createProposeFactTool("http://powerloom:8080", pbiTask, 5);

    await withFetch(answering(200, { itemId: "Q-7-002", existing: false }, sent), () => tool.handler({ ...input, kind: "known-issue" }));
    await withFetch(answering(200, { itemId: "Q-7-003", existing: false }, sent), () => tool.handler(input));

    assert.equal(sent[0].body.kind, "known-issue");
    assert.equal("kind" in sent[1].body, false);
  });

  it("takes only the three registers as a kind", () => {
    const shape = createProposeFactTool("http://powerloom:8080", pbiTask, 5).input as Record<string, { safeParse(value: unknown): { success: boolean } }>;

    assert.deepEqual(["fact", "known-issue", "open-question", "bug", ""].map((kind) => shape.kind.safeParse(kind).success), [true, true, true, false, false]);
    assert.equal(shape.kind.safeParse(undefined).success, true);
  });
});
