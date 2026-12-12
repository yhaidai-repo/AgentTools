import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import type { AgentRunSession } from "../AgentRunSession";
import { DuplicateGuard } from "../DuplicateGuard";
import { agentOf, coordinatorContext, flowTaskOf, orchestrated, orchestratedDb } from "../flowWorkers/fakeOrchestratedFlow";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";

type ItemRow = typeof localItem.$inferSelect;
type Row = Record<string, any>;
type Answer = { text: string; isError?: boolean };

const SPEC = { id: 291, fileName: "spec.md", sourceUrl: null, textChars: 4200 };
const FIGMA_CHART = { id: 113, fileName: "signals-chart.png", sourceUrl: null, textChars: null };
const PAGE = { url: "https://x.atlassian.net/wiki/spaces/S/pages/55/Signals-Generation", title: "Signals Architecture - Signals Generation", why: "the design", by: "user" };

const HAND_OFF = {
  to: "planner", item: "task", intent: "continue", gate: "none", title: "Plan the signals", package: { body: "Plan it in two steps.", results: [], items: [], notes: [] }, goal: "Plan the signal generation.",
  done_when: "A plan exists.", out_of_scope: null, effort: "trace", reason: "Planning follows.", evidence: [{ source: "S0", ref: "PBI", note: "as reported" }], blocking: true,
  options: [], recommended: null, user_decides: false, steps: [], form: null, doc_path: null, depends_on: [], blocked_by: [],
};

const TASK = {
  assignee: "planner", title: "Plan the signals", goal: "Plan the signal generation.", done_when: "A plan exists.", out_of_scope: null, effort: "trace", reason: "Planning follows.",
  evidence: [{ source: "S0", ref: "PBI", note: "as reported" }], blocking: true, depends_on: [], doc_path: null,
};

const RESULT = { status: "complete", body: "Read the PBI and the Confluence draft.", evidence: [{ source: "S0", ref: "PBI", note: "as reported" }] };

// The PBI's uploads and Confluence pages answer their own queries; every other read goes to the orchestrated flow's fake.
function dbOf(uploads: Row[], pages: Row[]): PowerLoomDb {
  const flow = orchestratedDb(orchestrated([{ to: "plan" }]));
  const chainOf = (rows: Row[]) => {
    const chain: Row = { from: () => chain, where: () => chain, orderBy: () => chain, then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject) };

    return chain;
  };

  return {
    select: (fields?: Row) => {
      if (fields && "textChars" in fields) {
        return chainOf(uploads);
      }

      if (fields && "pages" in fields) {
        return chainOf([{ pages }]);
      }

      return fields && "total" in fields ? chainOf([{ total: 0 }]) : flow.select(fields as never);
    },
    selectDistinctOn: (...args: unknown[]) => (flow.selectDistinctOn as (...given: unknown[]) => unknown)(...args),
  } as unknown as PowerLoomDb;
}

// The tools of the run of one node of the flow, as its toolset makes them; "lead" is the Coordinator.
async function runOf(test: TestContext, nodeId: string) {
  test.mock.method(globalThis, "fetch", async () => Response.json({ items: [] }));

  const root = await mkdtemp(join(tmpdir(), "coordinator-documents-"));

  test.after(() => rm(root, { recursive: true, force: true }));

  const context = { ...coordinatorContext(dbOf([SPEC, FIGMA_CHART], [PAGE])), skills: { skills: [] }, global: { dailyBudgetUsd: 50 } } as unknown as TaskContext;

  Object.assign(context.deps, { docsRoot: root, vaultRoot: root, captureRules: null, usageStore: {} });

  const task = { ...(flowTaskOf(nodeId) as object), kind: "coordinator", body: null } as unknown as ItemRow;
  const toolset = await AgentToolset.open({ ...context, agent: agentOf(nodeId === "lead" ? "coordinator" : "planner") }, { runId: 7, spentUsd: 0 } as unknown as AgentRunSession, task, { repos: noRepos(), guard: DuplicateGuard.none(), depth: 1, writers: [] });
  const tools = toolset.tools("PBI 12: signals");

  return { toolset, call: (name: string, input: object) => tools.find((tool) => tool.name === name)!.handler(input as never) as Promise<Answer> };
}

describe("the Coordinator of a PBI and the documents it did not read (KI-062)", () => {
  it("is refused a hand-off, a task and a result that leave out the spec, the chart and the page", async (test) => {
    const { call } = await runOf(test, "lead");

    for (const answer of [await call("hand_off", HAND_OFF), await call("task_create", TASK)]) {
      assert.equal(answer.isError, true);
      assert.match(answer.text, /ATT-291 \(spec\.md\): read it with read_attachment/);
      assert.match(answer.text, /ATT-113 \(signals-chart\.png\): it has no text: name it/);
      assert.match(answer.text, /Signals Architecture - Signals Generation .*: read it with read_confluence_page/);
    }

    const result = await call("write_result", RESULT);

    assert.equal(result.isError, true);
    assert.match(result.text, /neither read in this run nor named as not read/);
  });

  it("keeps a partial result as a checkpoint before the documents are read", async (test) => {
    const { call } = await runOf(test, "lead");

    const checkpoint = await call("write_result", { ...RESULT, status: "partial" });

    assert.equal(checkpoint.isError, undefined);
  });

  it("is let through once it read the spec and the page and named the chart as not read", async (test) => {
    const { toolset, call } = await runOf(test, "lead");

    toolset.readLog.add("the spec", { tool: "read_attachment", input: { id: "ATT-291" } });
    toolset.readLog.add("the page", { tool: "read_confluence_page", input: { url: PAGE.url } });

    const unnamed = await call("hand_off", HAND_OFF);
    const named = { ...HAND_OFF, package: { ...HAND_OFF.package, body: "Plan it. ATT-113 (the Figma chart) not read: an image, no text." } };

    assert.equal(unnamed.isError, true);
    assert.doesNotMatch(unnamed.text, /ATT-291|Signals Architecture/);
    assert.equal((await call("hand_off", named)).isError, undefined);
    assert.equal((await call("task_create", { ...TASK, goal: "Plan it. ATT-113 not read: an image." })).isError, undefined);
    assert.equal((await call("write_result", { ...RESULT, body: "Read the PBI, the spec and the page. ATT-113 not read: an image." })).isError, undefined);
  });

  it("does not check a hand-off to a person or a worker's run", async (test) => {
    const coordinator = await runOf(test, "lead");
    const worker = await runOf(test, "plan");

    assert.equal((await coordinator.call("hand_off", { ...HAND_OFF, to: "person", item: "question", options: ["Yes", "No"], recommended: "Yes" })).isError, undefined);
    assert.equal((await worker.call("write_result", RESULT)).isError, undefined);
  });
});
