import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { DuplicateGuard } from "../DuplicateGuard";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunOutput } from "../outputs/models/RunOutput";
import { AgentToolset } from "./AgentToolset";
import type { RunWriter } from "./models/RunWriter";

interface Sent {
  stepKey: string;
  kinds: string[];
}

// PowerLoom's outputs endpoint, answering the ids of an items output in order.
function powerloom(sent: Sent[]): void {
  globalThis.fetch = (async (input: Request | string | URL) => {
    const body = (await (input as Request).json()) as { stepKey: string | null; outputs: RunOutput[] };

    sent.push({ stepKey: body.stepKey ?? "", kinds: body.outputs.map((output) => output.kind) });

    const results = body.outputs.map((output) => (output.kind === "items" ? { ids: (output.payload as { items: unknown[] }).items.map((_, index) => `AT-7-00${index + 1}`), created: [] } : null));

    return new Response(JSON.stringify({ replayed: false, results, lines: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

function toolsetWith(writers: RunWriter[]): AgentToolset {
  const db = { execute: async () => ({ rows: [] }), select: () => ({ from: () => ({ where: async () => [] }) }), update: () => ({ set: () => ({ where: async () => undefined }) }), insert: () => ({ values: async () => undefined }), transaction: async (action: (tx: unknown) => Promise<unknown>) => action(db) } as unknown as PowerLoomDb;
  const context = { deps: { db, docsVaultName: "demo", powerloomUrl: "http://powerloom.test" }, agent: { id: "refiner", label: "Refiner", budgets: {}, capabilities: { integrations: {} } } } as never;
  const task = { id: "RT-7-001", pbiId: 7, vault: "demo", data: {}, title: "Refine" } as never;
  const toolset = Reflect.construct(AgentToolset, [context, { runId: 1 }, task, { repos: { repos: [] }, writers }, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;

  toolset.tasks.push({ assignee: "research", kind: "task", title: "Look", goal: "Why?", doneWhen: "Done", outOfScope: null, effort: "lookup", reason: "r", evidence: [], dependsOn: [], blocking: false, options: [], steps: [], form: null, docPath: null, handoff: null } as never);

  return toolset;
}

describe("the step that writes a run's created tasks", () => {
  it("is sent before the writers when no writer saves with the tasks, and they get the ids PowerLoom numbered", async () => {
    const sent: Sent[] = [];
    let seen: string[] = [];
    const writer: RunWriter = { integration: "plain", tools: () => [], commit: async (target) => { seen = target.taskIds; return []; } };

    powerloom(sent);
    await toolsetWith([writer]).commit(1);

    assert.deepEqual(sent.map((step) => step.stepKey), ["tasks"]);
    assert.deepEqual(seen, ["AT-7-001"]);
  });

  it("goes inside the step of a writer that saves with the tasks, which names them new:<n> until PowerLoom numbers them (KI-017)", async () => {
    const sent: Sent[] = [];
    let seen: string[] = [];
    const writer: RunWriter = {
      integration: "saving",
      savesWithTasks: true,
      tools: () => [],
      commit: async (target) => {
        seen = target.taskIds;
        target.taskStep!.committed(["AT-7-001"]);

        await commitRunOutputs("http://powerloom.test", target.runId, { rootRunId: target.rootRunId, stepKey: "refinement" }, [...target.taskStep!.outputs, { kind: "refinement", payload: {} }]);

        return [];
      },
    };

    powerloom(sent);

    const committed = await toolsetWith([writer]).commit(1);

    assert.deepEqual(sent, [{ stepKey: "refinement", kinds: ["items", "refinement"] }]);
    assert.deepEqual(seen, ["new:1"]);
    assert.deepEqual(committed.taskIds, ["AT-7-001"]);
  });

  it("is sent alone when the writer that saves with the tasks saved nothing (a run stopped early keeps its tasks)", async () => {
    const sent: Sent[] = [];
    const writer: RunWriter = { integration: "saving", savesWithTasks: true, tools: () => [], commit: async () => [] };

    powerloom(sent);

    const committed = await toolsetWith([writer]).commit(1);

    assert.deepEqual(sent.map((step) => [step.stepKey, step.kinds]), [["tasks", ["items"]]]);
    assert.deepEqual(committed.taskIds, ["AT-7-001"]);
  });
});
