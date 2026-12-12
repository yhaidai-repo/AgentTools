import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { agentRun, handoff, planningSnapshot, type PowerLoomDb } from "@powerloom/db";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { createHandOffTool } from "../handoff/handOffTool";
import type { TaskContext } from "../models/TaskContext";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { SharedRunState } from "../toolset/models/SharedRunState";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import type { PlanningFolder } from "./models/PlanningFolder";
import { PlanWriter } from "./PlanWriter";

// The plan reaches PowerLoom as run outputs: the commit sends them through the generated client, which uses the global fetch.
const powerloom = fakePowerLoom();

globalThis.fetch = powerloom.fetcher;
beforeEach(() => { powerloom.steps.length = 0; });

const sentOutputs = () => powerloom.steps.flatMap((step) => step.outputs);
const sentPlan = () => sentOutputs().find((output) => output.kind === "plan")?.payload as { owner: { pbiId: number | null; taskId: string | null }; schemaVersion: number; inspect: unknown; content: { requirements: unknown[] }; contentHash: string | null } | undefined;

const LIMITS = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;

const INSPECT = {
  schema_version: 1,
  phases: [{ dir: "01-archive", phase_id: "01", plans: [{ id: "01-01", file: "01-01-PLAN.md", wave: 1, tasks: [] }] }],
  requirements: [{ id: "ORD-01", text: "Expired orders are archived.", complete: false }],
};

const FOLDER: PlanningFolder = {
  inspect: async () => INSPECT,
  read: async (path) => (path.endsWith("PLAN.md") ? "---\nrequirements: [ORD-01]\n---\n" : null),
};

function baseHandOff(overrides: Record<string, unknown>) {
  return {
    to: "person", item: "task", intent: "review", gate: "approve", title: "Review the plan for expired orders",
    package: { body: "The plan archives expired orders (plan 01-01).", results: [], items: [], notes: [] },
    goal: "Approve the plan or name the changes.", done_when: "approve, or the changes to make", out_of_scope: null, effort: "lookup",
    reason: "Implementation starts only on an approved plan.", evidence: [{ source: "S0", ref: "PBI description", note: "orders past their expiry stay open" }],
    blocking: true, depends_on: [], options: [], steps: [], doc_path: null,
    ...overrides,
  };
}

const REVIEW = baseHandOff({});
const IMPLEMENT = baseHandOff({ to: "implement", intent: "continue", gate: "none", title: "Implement the plan", depends_on: ["new:1"] });
const QUESTION = baseHandOff({ item: "question", intent: "ask", gate: "none", title: "Archive after how many days?", options: ["30", "90"] });

// The hand_off calls of a run, as the tool records them.
async function handedOff(...calls: Record<string, unknown>[]): Promise<CreatedTask[]> {
  const tasks: CreatedTask[] = [];
  const tool = createHandOffTool(["implement"], tasks, noDuplicates, new ReadLog("orders past their expiry stay open"), LIMITS);

  for (const input of calls) {
    await tool.handler(input);
  }

  return tasks;
}

interface StoredPlanning {
  plan: { runId: number } | null;
  planRunIsThisTask: boolean;
  handoffs: { intent: string; gate: string; toItemId: string; assignee: string; data: unknown }[];
}

const NOTHING_STORED: StoredPlanning = { plan: null, planRunIsThisTask: false, handoffs: [] };

function rowsOf(rows: unknown[]) {
  return { then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(rows).then(resolve) };
}

// Records inserts and updates per table; selects find what `stored` holds (by default no earlier plan, run or hand-off),
// and the root task of a task without a PBI is `root` when given.
function recordingDb(root: { id: string } | null = null, stored: StoredPlanning = NOTHING_STORED) {
  const inserted: { table: unknown; values: any }[] = [];
  const updated: { table: unknown; changes: any }[] = [];
  const rootRows = rowsOf(root ? [root] : []);
  const selectFrom = (table: unknown) => {
    const joined = rowsOf(stored.handoffs);
    const planned = rowsOf(stored.plan ? [stored.plan] : []);
    const ran = rowsOf(stored.planRunIsThisTask ? [{ id: stored.plan?.runId }] : []);
    const chain = { innerJoin: () => chain, where: () => Object.assign(table === handoff ? joined : table === planningSnapshot ? planned : table === agentRun ? ran : rootRows, { orderBy: () => ({ limit: () => planned }) }) };

    return chain;
  };
  const db = {
    select: () => ({ from: selectFrom }),
    insert: (table: unknown) => ({ values: async (values: any) => { inserted.push({ table, values }); } }),
    update: (table: unknown) => ({ set: (changes: any) => ({ where: async () => { updated.push({ table, changes }); } }) }),
  } as unknown as PowerLoomDb;

  return { db, inserted, updated };
}

function writerWith(db: PowerLoomDb, worktree: string | null = "D:/worktrees/shop/powerloom-pbi-7"): PlanWriter {
  const context = { deps: { db, runWorktree: { current: worktree ? { repo: "shop", path: worktree } : null } } } as unknown as TaskContext;

  return new PlanWriter(context, () => FOLDER);
}

function targetOf(db: PowerLoomDb, tasks: CreatedTask[]): WriterTarget {
  const taskIds = tasks.map((_task, index) => `XT-7-00${index + 1}`);
  const handoffs = tasks.map((task, index) => ({ intent: task.handoff!.intent, toItemId: taskIds[index] }));

  return { deps: { db, powerloomUrl: "http://powerloom.test" }, task: { id: "DT-7-001", pbiId: 7, vault: "demo", data: {} }, runId: 41, rootRunId: 41, agentId: "planning", tasks, taskIds, handoffs, result: null, stoppedEarly: false } as unknown as WriterTarget;
}

async function writePlan(writer: PlanWriter): Promise<{ text: string; isError?: boolean }> {
  const [tool] = writer.tools(new ReadLog(""), { tasks: [] } as unknown as SharedRunState);

  return tool.handler({ summary: "Archive expired orders nightly.", checker_verdict: "passed", checker_issues: [], assumptions: [] });
}

describe("PlanWriter", () => {
  it("stores the plan as the PBI's next version with its inspect snapshot", async () => {
    const { db } = recordingDb();
    const writer = writerWith(db);

    assert.match((await writePlan(writer)).text, /Plan saved: 1 plans, 0 decisions, 1 requirements\./);
    await writer.commit(targetOf(db, await handedOff(REVIEW, IMPLEMENT)));

    const snapshot = sentPlan()!;
    assert.deepEqual([snapshot.owner, snapshot.schemaVersion, snapshot.inspect], [{ pbiId: 7, taskId: null }, 1, INSPECT]);
    assert.deepEqual(snapshot.content.requirements, [{ id: "ORD-01", text: "Expired orders are archived.", complete: false, plans: ["01-01"] }]);
    assert.deepEqual(powerloom.steps.map((step) => [step.runId, step.rootRunId, step.stepKey]), [[41, 41, "plan"]]);
  });

  it("stores a task's plan under its root task, not a PBI, with the hash of the work it was made from", async () => {
    const { db } = recordingDb({ id: "TT-001" });
    const writer = writerWith(db);
    const task = { id: "DT-003", pbiId: null, vault: "personal", data: {} };
    const target = { ...targetOf(db, await handedOff(REVIEW, IMPLEMENT)), task };

    await writePlan(writer);
    await writer.commit(target as unknown as WriterTarget);

    const snapshot = sentPlan()!;
    assert.deepEqual([snapshot.owner, snapshot.contentHash], [{ pbiId: null, taskId: "TT-001" }, null]);
    assert.equal(writer.settlement(), null);
  });

  it("is settled by the gated review and the implementation task behind it, which is marked to read the review", async () => {
    const { db } = recordingDb();
    const writer = writerWith(db);
    const tasks = await handedOff(REVIEW, IMPLEMENT);

    await writePlan(writer);
    await writer.commit(targetOf(db, tasks));

    assert.equal(writer.settlement(), null);
    assert.equal(tasks[0].steps.length, 2);
    assert.match(tasks[0].steps[0].reportBack, /Approve or Request changes/);
    assert.equal(tasks[0].form?.fields[0].id, "decision");
    assert.deepEqual(sentOutputs().find((output) => output.kind === "review-readers")?.payload, { taskIds: ["XT-7-002"] });
  });

  it("misses the review when a plan was written without one", async () => {
    const { db } = recordingDb();
    const writer = writerWith(db);

    await writePlan(writer);
    await writer.commit(targetOf(db, await handedOff(IMPLEMENT)));

    assert.deepEqual(writer.settlement(), { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" });
  });

  it("misses the implementation task when it doesn't wait for the review", async () => {
    const { db } = recordingDb();
    const writer = writerWith(db);

    await writePlan(writer);
    await writer.commit(targetOf(db, await handedOff(REVIEW, { ...IMPLEMENT, depends_on: [] })));

    assert.deepEqual(writer.settlement(), { kind: "missing", output: "the implementation task (hand_off to implement, intent continue, depends_on the review)" });
  });

  // The run config is on the task; the writer reads nothing else (it doesn't ask whether a flow is involved).
  async function settledWith(runConfig: Record<string, unknown> | null, ...calls: Record<string, unknown>[]) {
    const { db } = recordingDb();
    const writer = writerWith(db);
    const target = targetOf(db, await handedOff(...calls));

    await writePlan(writer);
    await writer.commit({ ...target, task: { ...target.task, data: runConfig ? { runConfig } : {} } } as WriterTarget);

    return writer.settlement();
  }

  it("needs no implementation task of a run with no required call to it, but still the review under approval ask", async () => {
    const flowRun = { approval: "ask", createTasks: [], mustHandOff: [] };

    assert.equal(await settledWith(flowRun, REVIEW), null);
    assert.equal(await settledWith({ approval: "ask", createTasks: ["implement"], mustHandOff: [] }, REVIEW), null);
    assert.deepEqual(await settledWith(flowRun), { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" });
  });

  it("needs no review of a run with approval auto, and its implementation task waits for none", async () => {
    const ungated = { ...IMPLEMENT, depends_on: [] };

    assert.equal(await settledWith({ approval: "auto", createTasks: [], mustHandOff: [] }), null);
    assert.equal(await settledWith({ approval: "auto" }, ungated), null);
    assert.deepEqual(await settledWith({ approval: "auto" }), { kind: "missing", output: "the implementation task (hand_off to implement, intent continue)" });
  });

  it("keeps a run without a run config as it was: the review and the gated implementation task", async () => {
    assert.equal(await settledWith(null, REVIEW, IMPLEMENT), null);
    assert.deepEqual(await settledWith(null, REVIEW, { ...IMPLEMENT, depends_on: [] }), { kind: "missing", output: "the implementation task (hand_off to implement, intent continue, depends_on the review)" });
    assert.deepEqual(await settledWith(null, IMPLEMENT), { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" });
  });

  it("leaves a run without a plan to the questions it asked, and misses the plan without them", async () => {
    const asked = recordingDb();
    const askingWriter = writerWith(asked.db);
    const silent = recordingDb();
    const silentWriter = writerWith(silent.db);

    await askingWriter.commit(targetOf(asked.db, await handedOff(QUESTION)));
    await silentWriter.commit(targetOf(silent.db, []));

    assert.equal(askingWriter.settlement(), null);
    assert.equal(sentPlan(), undefined);
    assert.deepEqual(silentWriter.settlement(), { kind: "missing", output: "a plan (write_plan) or the questions that stop it (hand_off to a person, intent ask)" });
  });

  describe("a re-run that writes no plan", () => {
    const FLOW_RUN = { approval: "ask", createTasks: [], mustHandOff: [] };
    const AGENT_RUN = { approval: "ask", createTasks: ["implement"], mustHandOff: ["implement"] };
    const EARLIER_PLAN = { plan: { runId: 8 }, planRunIsThisTask: true };
    const STORED_REVIEW = { intent: "review", gate: "approve", toItemId: "HT-002", assignee: "user", data: {} };
    const STORED_IMPLEMENTATION = { intent: "continue", gate: "none", toItemId: "XT-9", assignee: "implement", data: { dependsOn: ["HT-002"] } };

    async function rerun(runConfig: Record<string, unknown>, stored: Partial<StoredPlanning>, ...calls: Record<string, unknown>[]) {
      const { db } = recordingDb(null, { ...NOTHING_STORED, ...stored });
      const writer = writerWith(db);
      const target = targetOf(db, await handedOff(...calls));

      await writer.commit({ ...target, task: { ...target.task, data: { runConfig } } } as WriterTarget);

      return { settlement: writer.settlement(), wrotePlan: sentPlan() !== undefined };
    }

    it("settles on the plan and review an earlier run of the task stored, whether the review is approved or still open", async () => {
      const settled = await rerun(FLOW_RUN, { ...EARLIER_PLAN, handoffs: [STORED_REVIEW] });

      assert.deepEqual(settled, { settlement: null, wrotePlan: false });
    });

    it("owes no implementation task the earlier run already handed off behind the review", async () => {
      const stored = { ...EARLIER_PLAN, handoffs: [STORED_REVIEW, STORED_IMPLEMENTATION] };

      assert.equal((await rerun(AGENT_RUN, stored)).settlement, null);
    });

    it("still owes the implementation task when none exists, and accepts one that waits for the stored review", async () => {
      const stored = { ...EARLIER_PLAN, handoffs: [STORED_REVIEW] };
      const waiting = { ...IMPLEMENT, depends_on: [], blocked_by: ["HT-002"] };

      assert.deepEqual((await rerun(AGENT_RUN, stored)).settlement, { kind: "missing", output: "the implementation task (hand_off to implement, intent continue, depends_on the review)" });
      assert.equal((await rerun(AGENT_RUN, stored, waiting)).settlement, null);
      assert.deepEqual((await rerun(AGENT_RUN, stored, { ...IMPLEMENT, depends_on: [] })).settlement, { kind: "missing", output: "the implementation task (hand_off to implement, intent continue, depends_on the review)" });
    });

    it("still owes the review under approval ask when no hand-off of the task made one", async () => {
      const settled = await rerun(FLOW_RUN, { ...EARLIER_PLAN, handoffs: [] });

      assert.deepEqual(settled.settlement, { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" });
    });

    it("needs no stored review under approval auto, only an implementation task without a flow", async () => {
      const auto = { approval: "auto" };

      assert.equal((await rerun({ ...auto, createTasks: [], mustHandOff: [] }, EARLIER_PLAN)).settlement, null);
      assert.deepEqual((await rerun({ ...auto, createTasks: ["implement"], mustHandOff: ["implement"] }, EARLIER_PLAN)).settlement, { kind: "missing", output: "the implementation task (hand_off to implement, intent continue)" });
    });

    it("still owes a plan when the work target has none", async () => {
      const settled = await rerun(FLOW_RUN, { handoffs: [STORED_REVIEW] });

      assert.deepEqual(settled.settlement, { kind: "missing", output: "a plan (write_plan) or the questions that stop it (hand_off to a person, intent ask)" });
    });

    it("doesn't borrow a plan another task made", async () => {
      const settled = await rerun(FLOW_RUN, { plan: { runId: 8 }, planRunIsThisTask: false, handoffs: [STORED_REVIEW] });

      assert.deepEqual(settled.settlement, { kind: "missing", output: "a plan (write_plan) or the questions that stop it (hand_off to a person, intent ask)" });
    });

    it("leaves a run that writes a plan to its own hand-offs, whatever an earlier run stored", async () => {
      const { db } = recordingDb(null, { ...EARLIER_PLAN, handoffs: [STORED_REVIEW, STORED_IMPLEMENTATION] });
      const writer = writerWith(db);

      await writePlan(writer);
      await writer.commit(targetOf(db, []));

      assert.deepEqual(writer.settlement(), { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" });
    });
  });

  it("refuses write_plan in a run without a worktree", async () => {
    const { db } = recordingDb();
    const result = await writePlan(writerWith(db, null));

    assert.deepEqual(result, { text: "Not saved: this run has no worktree with a .planning/ folder.", isError: true });
  });
});
