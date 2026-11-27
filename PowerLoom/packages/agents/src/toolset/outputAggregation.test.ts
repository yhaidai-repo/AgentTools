import assert from "node:assert/strict";
import { it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { agentRun, codeReview, localItem, vaultCapture, type PowerLoomDb } from "@powerloom/db";
import { AgentToolset } from "./AgentToolset";
import { planOutputs } from "../planning/commitPlan";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { commitBetterReview } from "../betterReview/commitBetterReview";
import { DuplicateGuard } from "../DuplicateGuard";
import type { RunWriter } from "./models/RunWriter";

it("retains actual plan/review writer outputs together with tasks, captures, results and estimates", async () => {
  let outputs = ["earlier recording"];
  const inserted: { table: unknown; values: any }[] = [];
  const dialect = new PgDialect();
  const journal = new Map<string, unknown>();
  let failReview = true;
  const applied: string[] = [];
  const stored = new Map<string, string[]>();
  const linesOf: Record<string, string[]> = { items: ["HT-7-001"], plan: ["plan v1"], "review-comments": ["RC-7-001"], "review-summary": [], result: ["result: complete"], estimate: ["PBI-7 estimate"] };
  // PowerLoom's outputs endpoint: applies a step once per root run and step key, adds its lines to the run's outputs, answers a retry from its journal.
  globalThis.fetch = (async (input: Request | string | URL) => {
    const body = (await (input as Request).json()) as { rootRunId: number; stepKey: string; outputs: { kind: string }[] };
    const key = `${body.rootRunId}:${body.stepKey}`;
    const replay = stored.get(key);
    const reply = (lines: string[], replayed: boolean) => new Response(JSON.stringify({ replayed, results: body.outputs.map((output) => (output.kind === "items" ? { ids: ["HT-7-001"], created: [true] } : null)), lines }), { status: 200, headers: { "content-type": "application/json" } });

    if (replay) { outputs = [...new Set([...outputs, ...replay])]; return reply(replay, true); }
    if (failReview && body.stepKey === "review") return new Response(JSON.stringify({ status: 500, detail: "synthetic review commit failure" }), { status: 500, headers: { "content-type": "application/problem+json" } });

    const lines = body.outputs.flatMap(output => linesOf[output.kind] ?? []);

    applied.push(body.stepKey);
    stored.set(key, lines);
    outputs = [...new Set([...outputs, ...lines])];

    return reply(lines, false);
  }) as typeof fetch;
  const fake = {
    transaction: async (action: (tx: unknown) => Promise<unknown>) => {
      const before = { outputs: [...outputs], inserted: inserted.length, journal: new Map(journal) };
      try { return await action(fake); }
      catch (error) { outputs = before.outputs; inserted.length = before.inserted; journal.clear(); for (const entry of before.journal) journal.set(...entry); throw error; }
    },
    select: () => ({ from: (table: unknown) => ({ where: () => {
      const result = { then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(table === agentRun ? [{ outputs: [...outputs] }] : table === codeReview ? [{ status: "active" }] : []).then(resolve), for: async () => [], orderBy: () => ({ limit: async () => [] }) };
      return result;
    } }) }),
    insert: (table: unknown) => ({ values: (values: any) => {

      inserted.push({ table, values });
      return { returning: async () => [{ id: 1 }], onConflictDoNothing: async () => undefined };
    } }),
    update: (table: unknown) => ({ set: (changes: any) => ({ where: async () => {
      if (table === agentRun && changes.outputs) outputs = [...new Set([...outputs, ...JSON.parse(dialect.sqlToQuery(changes.outputs).params[0] as string)])];
    } }) }),
    execute: async (statement: any) => {
      const query = dialect.sqlToQuery(statement);
      if (query.sql.includes("select result from agent_commit_step")) return { rows: journal.has(String(query.params[1])) ? [{ result: journal.get(String(query.params[1])) }] : [] };
      if (query.sql.includes("insert into agent_commit_step")) journal.set(String(query.params[1]), JSON.parse(query.params[2] as string));
      return { rows: [{ id: "HT-7-001" }] };
    },
  };
  const db = fake as unknown as PowerLoomDb;
  const task = { id: "AT-7-001", pbiId: 7, vault: "demo", data: {}, title: "Synthetic" } as any;
  const context = { deps: { db, docsVaultName: "demo", powerloomUrl: "http://powerloom.test" }, agent: { id: "synthetic", label: "Synthetic", budgets: {}, capabilities: { integrations: {} } } } as any;
  const writers: RunWriter[] = [
    { integration: "writePlan", tools: () => [], commit: async target => {
      await commitRunOutputs("http://powerloom.test", target.runId, { rootRunId: target.rootRunId, stepKey: "plan" }, planOutputs({ owner: { pbiId: 7, taskId: null }, ...({ content: { summary: "Synthetic", decisions: [], autoChoices: [], requirements: [], plans: [], checker: { verdict: "passed", issues: [] }, risks: [], assumptions: [] }, inspect: { schema_version: 1 } } as any), contentHash: null }, []));
      return [];
    } },
    { integration: "reviewPullRequests", tools: () => [], commit: async target => {
      const result = { verdict: "ready", assessment: "Synthetic", goals: [], criteria: [], businessLogic: "Synthetic", risks: [], notReviewed: [] };
      const run = { checkout: { sourceCommit: "head" }, context: { pr: { id: 7, sourceCommit: "head", iteration: 1, origin: "github" }, otherReviews: {}, previous: null, rules: { path: "code-rules/Synthetic.md" }, repo: { name: "synthetic" } }, outdatedIds: [], mode: { kind: "full", reason: "Synthetic" }, draft: { summary: null, result, updates: [], reviewerNotes: [], rules: [], comments: [{ path: "demo.ts", startLine: 1, endLine: 1, severity: "minor", body: "Synthetic" }] } };
      await commitBetterReview(context.deps, task, run as any, { runId: target.runId, rootRunId: target.rootRunId, stepKey: "review" }, []);
      return [];
    } },
  ];
  // Exercise commit on the actual shared toolset without unrelated opening/read integrations.
  const toolset = Reflect.construct(AgentToolset, [context, { runId: 1 }, task, { repos: { repos: [] }, writers }, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;
  toolset.tasks.push({ assignee: "user", kind: "human", title: "Synthetic", goal: "Synthetic", reason: "Synthetic", doneWhen: "Done", outOfScope: "", steps: [], evidence: [], dependsOn: [], blocking: true } as any);
  toolset.captures.push({ name: "demo-synthetic", project: "demo", title: "Synthetic", target: "demo", captured: ["Synthetic"], assumptions: [], toFill: [] });
  toolset.result.record({ status: "complete", body: "Synthetic", data: null, evidence: [], waitingFor: [] });
  toolset.estimate.record({ humanHours: 2, agentHours: 1, userHours: null, stages: null, complexity: 1, confidence: "high", basis: "Synthetic" });
  await assert.rejects(toolset.commit(1), /review commit failure/);
  assert.ok(outputs.includes("plan v1"));
  assert.ok(!outputs.includes("RC-7-001"));
  failReview = false;
  await toolset.commit(1);
  assert.deepEqual(outputs, ["earlier recording", "HT-7-001", "CAP-1", "plan v1", "RC-7-001", "result: complete", "PBI-7 estimate"]);
  assert.equal(inserted.filter(entry => entry.table === vaultCapture).length, 1);
  assert.equal(inserted.some(entry => entry.table === localItem), false);
  assert.deepEqual(applied.map((step) => step.split(":")[0]), ["tasks", "plan", "review", "result", "estimate"]);
});
