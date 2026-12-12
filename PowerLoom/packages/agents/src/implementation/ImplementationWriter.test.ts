import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { createHandOffTool } from "../handoff/handOffTool";
import type { TaskContext } from "../models/TaskContext";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { SharedRunState } from "../toolset/models/SharedRunState";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import type { ConversationStore } from "@agenttools/runtime";
import { replayDraft } from "../resume/replayDraft";
import { ImplementationWriter } from "./ImplementationWriter";

// The build reaches PowerLoom as run outputs: the commit sends them through the generated client, which uses the global fetch.
const powerloom = fakePowerLoom();

globalThis.fetch = powerloom.fetcher;
beforeEach(() => { powerloom.steps.length = 0; });

const sentOutput = (kind: string) => powerloom.steps.flatMap((step) => step.outputs).find((output) => output.kind === kind)?.payload as any;
import type { RunBuildLog } from "../sandbox/models/RunBuildLog";
import type { RunWorktreeSlot } from "../sandbox/models/RunWorktreeSlot";
import type { SandboxBuildRun } from "../sandbox/models/SandboxBuildRun";
import type { BuildSource } from "./models/BuildSource";
import type { HandOver } from "./models/HandOver";
import type { PreparedImplementation } from "./models/PreparedImplementation";

const LIMITS = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const WORKTREE = "/cache/.worktrees/demo/shop/powerloom-pbi-7";
const TASK = { id: "XT-7-001", pbiId: 7, vault: "demo", data: {} } as never;

const WORKSPACE = { repo: { name: "shop", remoteUrl: "https://example.invalid/shop", defaultBranch: "main" }, branch: "powerloom/pbi-7", baseBranch: "main", gsd: true };
const NOTHING_HANDED_ON: ReadonlyMap<string, string> = new Map();
const PERSON_TAKES: HandOver = { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: NOTHING_HANDED_ON };
const APPROVED: PreparedImplementation = { subject: "PBI", handOver: PERSON_TAKES, outcome: { kind: "approved", reviewId: "HT-7-002", planVersion: 2 }, workspace: WORKSPACE, commands: { build: null, test: "dotnet test" } };
const REPLAN: PreparedImplementation = { subject: "PBI", handOver: PERSON_TAKES, outcome: { kind: "replan", reviewId: "HT-7-002", reason: "HT-7-002 asked for changes", corrections: "changes: 30 days" }, workspace: null, commands: { build: null, test: null } };
const BLOCKED: PreparedImplementation = { subject: "PBI", handOver: PERSON_TAKES, outcome: { kind: "blocked", reason: "HT-7-002 was cancelled: the review never approved the plan." }, workspace: null, commands: { build: null, test: null } };

const BUILT: PreparedImplementation = { ...APPROVED, commands: { build: "dotnet build Shop.sln", test: "dotnet test Shop.sln" } };
const TESTED = { command: "dotnet test", exitCode: 0, problem: null, at: "2026-10-29T10:00:00.000Z" };

const SOURCE: BuildSource = {
  planning: {
    inspect: async () => ({ schema_version: 1, phases: [{ dir: "01-archive", phase_id: "01", verification: { status: "passed" }, uat: { unresolved: [] }, plans: [{ id: "01-01", file: "01-01-PLAN.md", hasSummary: true, tasks: [{ name: "a" }] }] }] }),
    read: async () => null,
  },
  commits: async () => [{ sha: "a1", message: "feat(01-01): archive expired orders" }],
  head: async () => "a1",
  agentFilesAdded: async () => [],
};

function step(action: string) {
  return { action, source: "other", resource: "The PBI branch's worktree", query: null, timeRange: null, reportBack: "done, or what you found" };
}

function baseHandOff(overrides: Record<string, unknown>) {
  return {
    to: "person", item: "task", intent: "review", gate: "none", title: "Review powerloom/pbi-7, push it and open the pull request",
    package: { body: "The plan is built on powerloom/pbi-7; verification passed.", results: [], items: [], notes: [] },
    goal: "The branch is reviewed, pushed and its pull request opened.", done_when: "the pull request is open", out_of_scope: null, effort: "lookup",
    reason: "The agent never pushes.", evidence: [{ source: "S0", ref: "PBI description", note: "orders past their expiry stay open" }],
    blocking: true, depends_on: [], options: [], steps: [step("Review the commits"), step("Push the branch and open the pull request")], doc_path: null,
    ...overrides,
  };
}

const HAND_OVER = baseHandOff({});
const PLANNING = baseHandOff({ to: "planning", intent: "continue", title: "Plan again with the review's changes", steps: [], package: { body: "changes: 30 days", results: [], items: ["HT-7-002"], notes: [] } });

async function handedOff(...calls: Record<string, unknown>[]): Promise<CreatedTask[]> {
  const tasks: CreatedTask[] = [];
  const tool = createHandOffTool(["planning"], tasks, noDuplicates, new ReadLog("orders past their expiry stay open"), LIMITS);

  for (const input of calls) {
    await tool.handler(input);
  }

  return tasks;
}

// Records inserts and updates per table, and the worktree holds; every select finds no earlier version, and the root task
// of a task without a PBI is `root` when given.
function recordingDb(root: { id: string } | null = null) {
  const inserted: { table: unknown; values: any }[] = [];
  const updated: { table: unknown; changes: any }[] = [];
  const held: { path: string; reason: string }[] = [];
  const empty = { then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve([]).then(resolve) };
  const rootRows = { then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(root ? [root] : []).then(resolve) };
  const db = {
    select: () => ({ from: () => ({ where: () => Object.assign(rootRows, { orderBy: () => ({ limit: () => empty }) }), innerJoin: () => ({ where: async () => [] }) }) }),
    insert: (table: unknown) => ({ values: async (values: any) => { inserted.push({ table, values }); } }),
    update: (table: unknown) => ({ set: (changes: any) => ({ where: async () => { updated.push({ table, changes }); } }) }),
  } as unknown as PowerLoomDb;
  const repoCache = { holdWorktree: async (path: string, reason: string) => { held.push({ path, reason }); } };

  return { db, repoCache, inserted, updated, held };
}

function writerWith(db: PowerLoomDb, prepared: PreparedImplementation, log: RunBuildLog = restoredLog(TESTED), source: BuildSource = SOURCE, slot: RunWorktreeSlot = { current: { repo: "shop", path: WORKTREE } }): ImplementationWriter {
  const context = { deps: { db, runWorktree: slot, runBuildLog: log } } as unknown as TaskContext;

  return new ImplementationWriter(context, () => source, async () => prepared);
}

// The run restored shop, then ran these builds and tests.
function restoredLog(...runs: SandboxBuildRun[]): RunBuildLog {
  return { runs, restores: [{ repo: "shop", ok: true, at: "2026-10-29T09:59:00.000Z" }] };
}

function sandboxRun(command: string, exitCode: number | null, problem: string | null = null): SandboxBuildRun {
  return { command, exitCode, problem, at: "2026-10-29T10:00:00.000Z" };
}

function targetOf(recorded: ReturnType<typeof recordingDb>, tasks: CreatedTask[]): WriterTarget {
  const taskIds = tasks.map((_task, index) => `XT-7-00${index + 2}`);
  const handoffs = tasks.map((task, index) => ({ intent: task.handoff!.intent, toItemId: taskIds[index] }));

  return { deps: { db: recorded.db, repoCache: recorded.repoCache, powerloomUrl: "http://powerloom.test" }, task: TASK, runId: 52, rootRunId: 52, agentId: "implementation", tasks, taskIds, handoffs, result: null, stoppedEarly: false } as unknown as WriterTarget;
}

async function writeImplementation(writer: ImplementationWriter): Promise<{ text: string; isError?: boolean }> {
  const [tool] = writer.tools(new ReadLog(""), { tasks: [] } as unknown as SharedRunState);

  return tool.handler({ summary: "Expired orders are archived nightly.", pr_title: "Archive expired orders", verdict: "phase 01 passed", checkpoints: [] });
}

describe("ImplementationWriter", () => {
  it("saves no build while GSD's review names a broken rule", async () => {
    const reviewed: BuildSource = { ...SOURCE, planning: { ...SOURCE.planning, read: async (path) => path.endsWith("01-REVIEW.md") ? "### WR-01: N+1\n\nBreaks GR-012.\n" : null } };
    const writer = writerWith(recordingDb().db, APPROVED, restoredLog(TESTED), reviewed);

    await writer.workspace(TASK);
    const saved = await writeImplementation(writer);

    assert.equal(saved.isError, true);
    assert.match(saved.text, /Not saved: GSD's reports still name broken code rules: GR-012 \(01-REVIEW\.md WR-01\)/);
  });

  it("builds only an approved plan in its worktree, with the run's config kept", async () => {
    const recorded = recordingDb();
    const approved = writerWith(recorded.db, APPROVED);
    const replan = writerWith(recorded.db, REPLAN);

    const workspace = await approved.workspace(TASK);

    assert.deepEqual(workspace?.workspace, WORKSPACE);
    assert.equal((await workspace!.toolPolicy({ callId: "c", name: "Write", input: { file_path: ".planning/config.json" }, taskId: null, agentType: null })).allow, false);
    assert.equal(await replan.workspace(TASK), null);
    assert.match((await replan.contextBlocks(TASK))[0], /outcome="replan"/);
  });

  it("applies the stored plan mode after the shared policy: a trivial run refuses sub-agents, a plan without a mode allows them, both refuse the ship step", async () => {
    const recorded = recordingDb();
    const trivial = await writerWith(recorded.db, { ...APPROVED, mode: { level: "trivial", reason: "one file" } }).workspace(TASK);
    const unstored = await writerWith(recorded.db, { ...APPROVED, mode: null }).workspace(TASK);
    const subAgent = { callId: "c1", name: "Agent", input: { subagent_type: "gsd-executor" }, taskId: null, agentType: null };
    const ship = { callId: "c2", name: "Skill", input: { skill: "gsd-ship" }, taskId: null, agentType: null };

    assert.equal((await trivial!.toolPolicy(subAgent)).allow, false);
    assert.equal((await trivial!.toolPolicy(ship)).allow, false);
    assert.equal((await unstored!.toolPolicy(subAgent)).allow, true);
    assert.equal((await unstored!.toolPolicy(ship)).allow, false);
  });

  it("saves a medium plan's build from its quick task, though GSD's planning inspect lists no phase", async () => {
    const recorded = recordingDb();
    const mode = { level: "medium" as const, reason: "4 files", quickTask: ".planning/quick/261202-cgb-csv-delimiter" };
    const plans = [{ id: "261202-cgb", objective: "Delimiter and CLI", tasks: [{ name: "a", files: ["csv.js"] }] }] as never;
    const summary = "---\nstatus: complete\n---\n# Summary\n";
    const quick: BuildSource = { ...SOURCE, planning: { inspect: async () => ({ schema_version: 1, phases: [] }), read: async (path) => path.endsWith("261202-cgb-SUMMARY.md") ? summary : null } };
    const writer = writerWith(recorded.db, { ...APPROVED, mode, plans }, restoredLog(TESTED), quick);

    await writer.contextBlocks(TASK);

    assert.match((await writeImplementation(writer)).text, /Implementation saved: 1 of 1 plans done/);
  });

  it("stores the build with its hand-over task, notes the branch on that task and holds the worktree until it closes", async () => {
    const recorded = recordingDb();
    const writer = writerWith(recorded.db, APPROVED);

    await writer.contextBlocks(TASK);
    assert.match((await writeImplementation(writer)).text, /Implementation saved: 1 of 1 plans done, 1 commits on powerloom\/pbi-7, hand-over ready\./);
    await writer.commit(targetOf(recorded, await handedOff(HAND_OVER)));

    const snapshot = sentOutput("build");
    const note = sentOutput("hand-over-note");
    assert.deepEqual([snapshot.owner, snapshot.schemaVersion, snapshot.planVersion, powerloom.steps[0].runId], [{ pbiId: 7, taskId: null }, 1, 2, 52]);
    assert.deepEqual(snapshot.content.handOver, { state: "ready", verdict: "phase 01 passed", prTitle: "Archive expired orders", itemId: "XT-7-002" });
    assert.equal(snapshot.content.worktree, WORKTREE);
    assert.equal(note.taskId, "XT-7-002");
    assert.match(String(note.block), /\*\*Branch:\*\* `powerloom\/pbi-7` in shop, from `main`, head `a1`, one local commit `feat\(01-01\): archive expired orders`; nothing is pushed\./);
    assert.match(String(note.block), /\*\*Title:\*\* Archive expired orders/);
    assert.deepEqual(recorded.held, [{ path: WORKTREE, reason: "PowerLoom: XT-7-002 (review the branch, push, open the pull request) keeps this worktree until it closes" }]);
    assert.deepEqual(powerloom.steps.map((step) => [step.rootRunId, step.stepKey, step.outputs.map((output) => output.kind)]), [[52, "build", ["build", "hand-over-note"]]]);
    assert.equal(writer.settlement(), null);
  });

  it("stores a task's build under its root task, with the plan version it executed", async () => {
    const recorded = recordingDb({ id: "TT-001" });
    const writer = writerWith(recorded.db, APPROVED);
    const task = { id: "XT-004", pbiId: null, vault: "personal", data: {} };

    await writer.contextBlocks(TASK);
    await writeImplementation(writer);
    await writer.commit({ ...targetOf(recorded, await handedOff(HAND_OVER)), task } as unknown as WriterTarget);

    const snapshot = sentOutput("build");
    assert.deepEqual([snapshot.owner, snapshot.planVersion, powerloom.steps[0].runId], [{ pbiId: null, taskId: "TT-001" }, 2, 52]);
  });

  it("saves no build while the branch's commits add the run's working files, and says which", async () => {
    const recorded = recordingDb();
    const writer = writerWith(recorded.db, APPROVED, restoredLog(TESTED), { ...SOURCE, agentFilesAdded: async () => [".planning/STATE.md"] });

    await writer.contextBlocks(TASK);

    const saved = await writeImplementation(writer);

    assert.equal(saved.isError, true);
    assert.match(saved.text, /^Not saved: The branch was not handed over: its commits add \.planning\/STATE\.md/);
  });

  describe("the one hand-over commit (KI-023)", () => {
    it("names the run's hand-over commit `#<id> <commit_summary>` once the build is saved, and says the runner folds the commits into it", async () => {
      const slot: RunWorktreeSlot = { current: { repo: "shop", path: WORKTREE } };
      const writer = writerWith(recordingDb().db, APPROVED, restoredLog(TESTED), SOURCE, slot);
      const [tool] = writer.tools(new ReadLog(""), { tasks: [] } as unknown as SharedRunState);

      await writer.contextBlocks(TASK);

      const saved = await tool.handler({ summary: "Expired orders are archived nightly.", pr_title: "PBI 7: Archive expired orders", commit_summary: "Archive expired orders nightly", verdict: "phase 01 passed", checkpoints: [] });

      assert.equal(slot.handOverCommit, "#7 Archive expired orders nightly");
      assert.match(saved.text, /PowerLoom folds the branch's commits into one commit: #7 Archive expired orders nightly\. Don't squash, amend or reset the branch yourself\./);
    });

    it("takes the pull request's title, without the id it starts with, when no commit summary is given", async () => {
      const slot: RunWorktreeSlot = { current: { repo: "shop", path: WORKTREE } };
      const writer = writerWith(recordingDb().db, APPROVED, restoredLog(TESTED), SOURCE, slot);
      const [tool] = writer.tools(new ReadLog(""), { tasks: [] } as unknown as SharedRunState);

      await writer.contextBlocks(TASK);
      await tool.handler({ summary: "Expired orders are archived nightly.", pr_title: "PBI 7: Archive expired orders", verdict: "phase 01 passed", checkpoints: [] });

      assert.equal(slot.handOverCommit, "#7 Archive expired orders");
    });

    it("names the commit when a continued run replays write_implementation before its worktree is open", async () => {
      const slot: RunWorktreeSlot = { current: null };
      const writer = writerWith(recordingDb().db, APPROVED, restoredLog(TESTED), SOURCE, slot);
      const input = { summary: "Expired orders are archived nightly.", pr_title: "Archive expired orders", commit_summary: "Archive expired orders nightly", verdict: "phase 01 passed", checkpoints: [] };
      const store = { exists: async () => true, toolCalls: async () => [{ callId: "c1", name: "write_implementation", input, isError: false, output: "Implementation saved" }], remove: async () => undefined } as unknown as ConversationStore;

      await writer.contextBlocks(TASK);
      await replayDraft(store, "conversation-1", writer.tools(new ReadLog(""), { tasks: [] } as unknown as SharedRunState), { withDrafts: true });

      assert.equal(slot.handOverCommit, "#7 Archive expired orders nightly");
    });

    it("names no commit for a run that builds nothing (the plan went back to planning)", async () => {
      const slot: RunWorktreeSlot = { current: null };
      const writer = writerWith(recordingDb().db, REPLAN, restoredLog(TESTED), SOURCE, slot);

      await writer.contextBlocks(TASK);
      await writeImplementation(writer);

      assert.equal(slot.handOverCommit, undefined);
    });

    it("names no commit while the build is not saved", async () => {
      const slot: RunWorktreeSlot = { current: { repo: "shop", path: WORKTREE } };
      const writer = writerWith(recordingDb().db, APPROVED, restoredLog(TESTED), { ...SOURCE, agentFilesAdded: async () => [".planning/STATE.md"] }, slot);

      await writer.contextBlocks(TASK);
      await writeImplementation(writer);

      assert.equal(slot.handOverCommit, undefined);
    });

    it("stores the commit and head the branch has after the run, not the checkpoint commits write_implementation saw", async () => {
      const recorded = recordingDb();
      const branch = { commits: [{ sha: "a1", message: "feat(01-01): archive" }, { sha: "a2", message: "test(01-01): failing test" }, { sha: "a3", message: "fix(01-01): review" }], head: "a3" };
      const source: BuildSource = { ...SOURCE, commits: async () => branch.commits, head: async () => branch.head };
      const writer = writerWith(recorded.db, APPROVED, restoredLog(TESTED), source);

      await writer.contextBlocks(TASK);
      await writeImplementation(writer);
      branch.commits = [{ sha: "s1", message: "#7 Archive expired orders" }];
      branch.head = "s1";
      await writer.commit(targetOf(recorded, await handedOff(HAND_OVER)));

      const snapshot = sentOutput("build");

      assert.deepEqual([snapshot.content.commits, snapshot.content.headSha], [[{ sha: "s1", message: "#7 Archive expired orders" }], "s1"]);
      assert.match(String(sentOutput("hand-over-note").block), /head `s1`, one local commit `#7 Archive expired orders`; nothing is pushed\./);
    });

    it("keeps the commits write_implementation saw when the branch can't be read after the run", async () => {
      const recorded = recordingDb();
      const reads = { count: 0 };
      const headReadOnce = async (): Promise<string> => {
        reads.count += 1;

        if (reads.count > 1) {
          throw new Error("worktree gone");
        }

        return "a1";
      };
      const source: BuildSource = { ...SOURCE, head: headReadOnce };
      const writer = writerWith(recorded.db, APPROVED, restoredLog(TESTED), source);

      await writer.contextBlocks(TASK);
      await writeImplementation(writer);
      await writer.commit(targetOf(recorded, await handedOff(HAND_OVER)));

      assert.equal(sentOutput("build").content.headSha, "a1");
    });
  });

  it("misses the build, then the hand-over, of an approved plan", async () => {
    const unbuilt = recordingDb();
    const unbuiltWriter = writerWith(unbuilt.db, APPROVED);
    const kept = recordingDb();
    const keptWriter = writerWith(kept.db, APPROVED);

    await unbuiltWriter.contextBlocks(TASK);
    await unbuiltWriter.commit(targetOf(unbuilt, []));
    await keptWriter.contextBlocks(TASK);
    await writeImplementation(keptWriter);
    await keptWriter.commit(targetOf(kept, []));

    assert.deepEqual(unbuiltWriter.settlement(), { kind: "missing", output: "the implementation (write_implementation)" });
    assert.deepEqual(keptWriter.settlement(), { kind: "missing", output: "the hand-over (hand_off to a person, intent review: review the branch, push it, open the pull request)" });
    assert.deepEqual(kept.held, []);
  });

  it("is settled by the planning task that takes the review's changes back, and refuses to record a build", async () => {
    const recorded = recordingDb();
    const writer = writerWith(recorded.db, REPLAN);
    const silent = writerWith(recorded.db, REPLAN);

    await writer.contextBlocks(TASK);
    await silent.contextBlocks(TASK);
    const refused = await writeImplementation(writer);
    await writer.commit(targetOf(recorded, await handedOff(PLANNING)));
    await silent.commit(targetOf(recorded, []));

    assert.deepEqual(refused, { text: "Not saved: this run has no worktree to build in.", isError: true });
    assert.equal(writer.settlement(), null);
    assert.deepEqual(silent.settlement(), { kind: "missing", output: "the planning task (hand_off to planning, intent continue, with the review's changes)" });
  });

  it("blocks the task for a person when the review never approved, whatever the run handed off", async () => {
    const recorded = recordingDb();
    const writer = writerWith(recorded.db, BLOCKED);

    await writer.contextBlocks(TASK);
    await writer.commit(targetOf(recorded, await handedOff(PLANNING)));

    assert.deepEqual(writer.settlement(), { kind: "blocked", reason: "HT-7-002 was cancelled: the review never approved the plan." });
  });

  it("saves nothing while the repo's build command never passed or its test never ran in the run's sandbox", async () => {
    const recorded = recordingDb();
    const restoreFailed = sandboxRun("dotnet build Shop.sln", 1, "The package restore before it did not fully succeed: NU1301 Unable to load the service index");
    const unbuilt = writerWith(recorded.db, BUILT, { runs: [], restores: [] });
    const red = writerWith(recorded.db, BUILT, restoredLog(restoreFailed));
    const untested = writerWith(recorded.db, BUILT, restoredLog(sandboxRun("dotnet build Shop.sln", 0)));
    const fixed = writerWith(recorded.db, BUILT, restoredLog(restoreFailed, sandboxRun("cd src && dotnet build Shop.sln", 0), sandboxRun("dotnet test Shop.sln --no-build", 0)));

    for (const writer of [unbuilt, red, untested, fixed]) {
      await writer.contextBlocks(TASK);
    }

    const refusals = [await writeImplementation(unbuilt), await writeImplementation(red), await writeImplementation(untested)];
    const saved = await writeImplementation(fixed);

    assert.ok(refusals.every((refusal) => refusal.isError));
    assert.match(refusals[0].text, /^Not saved: no build ran in this run's sandbox \(the repo's build command: `dotnet build Shop\.sln`\)\.\nNo sandbox_restore of shop ran in this run: restore first .*\nRun the build command in Bash/);
    assert.doesNotMatch(refusals[1].text, /No sandbox_restore/);
    assert.match(refusals[1].text, /^Not saved: the last build did not pass: `dotnet build Shop\.sln` failed with exit code 1 \(The package restore before it did not fully succeed: NU1301/);
    assert.match(refusals[1].text, /end with write_result, status blocked, quoting the exact error\. What an earlier conversation said about a feed or the sandbox is no reason/);
    assert.match(refusals[2].text, /^Not saved: no test ran in this run's sandbox \(the repo's test command: `dotnet test Shop\.sln`\)/);
    assert.match(saved.text, /\nBuild: `cd src && dotnet build Shop\.sln` passed; test `dotnet test Shop\.sln --no-build` passed\.\n/);
    assert.equal(fixed.settlement()?.kind, "missing");
  });

  it("saves nothing when GSD finished no plan, whatever was committed by hand", async () => {
    const recorded = recordingDb();
    const handEdited: BuildSource = {
      ...SOURCE,
      planning: { ...SOURCE.planning, inspect: async () => ({ schema_version: 1, phases: [{ dir: "01-archive", phase_id: "01", uat: { unresolved: [] }, plans: [{ id: "01-01", file: "01-01-PLAN.md", hasSummary: false, tasks: [{ name: "a" }] }, { id: "01-02", file: "01-02-PLAN.md", hasSummary: false, tasks: [{ name: "b" }] }] }] }) },
    };
    const writer = writerWith(recorded.db, BUILT, restoredLog(sandboxRun("dotnet build Shop.sln", 0), sandboxRun("dotnet test Shop.sln", 0)), handEdited);

    await writer.contextBlocks(TASK);
    const refused = await writeImplementation(writer);
    await writer.commit(targetOf(recorded, []));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /^Not saved: 0 of 2 plans are done\.\nRun Skill gsd-execute-phase for each phase with plans not done/);
    assert.deepEqual(writer.settlement(), { kind: "missing", output: "the implementation (write_implementation)" });
  });

  it("hands over unbuilt when no build command is configured, naming the missing setting, and a failing test leaves gaps", async () => {
    const recorded = recordingDb();
    const writer = writerWith(recorded.db, APPROVED, restoredLog(sandboxRun("dotnet test", 1)));

    await writer.contextBlocks(TASK);
    const saved = await writeImplementation(writer);
    await writer.commit(targetOf(recorded, await handedOff(HAND_OVER)));

    const note = sentOutput("hand-over-note");
    assert.match(saved.text, /hand-over gaps\.\nBuild: not built: shop has no build command \(set it under Settings → Repositories, or with repo_saveCommands\); test `dotnet test` failed with exit code 1\./);
    assert.match(String(note.block), /\*\*Build in the sandbox:\*\* not built: shop has no build command/);
    assert.match((await writer.contextBlocks(TASK))[0], /No build command is configured for this repo/);
    assert.equal(writer.settlement(), null);
  });
});

describe("ImplementationWriter on a run with approval auto", () => {
  const AUTO: PreparedImplementation = { ...APPROVED, handOver: { ...PERSON_TAKES, toPerson: false, nextSteps: ["review"] } };
  const AFTER_REVIEW: PreparedImplementation = { ...APPROVED, handOver: { ...PERSON_TAKES, nextSteps: ["review"], personWaitsFor: "review" } };
  const TO_REVIEW = baseHandOff({ to: "review", intent: "continue", title: "Review powerloom/pbi-7", steps: [] });

  // The run's hand_off tool, checked by the writer as the toolset wires it.
  function handOffToolOf(writer: ImplementationWriter, tasks: CreatedTask[]) {
    return createHandOffTool(["planning", "review"], tasks, noDuplicates, new ReadLog("orders past their expiry stay open"), LIMITS, undefined, undefined, undefined, (task, earlier) => writer.handOffProblem(task, earlier));
  }

  async function builtAutoRun(recorded: ReturnType<typeof recordingDb>, prepared: PreparedImplementation = AUTO): Promise<ImplementationWriter> {
    const writer = writerWith(recorded.db, prepared);

    await writer.contextBlocks(TASK);
    await writeImplementation(writer);

    return writer;
  }

  it("refuses the hand-over to a person and says to hand off to review", async () => {
    const writer = await builtAutoRun(recordingDb());
    const tasks: CreatedTask[] = [];

    const refused = await handOffToolOf(writer, tasks).handler(HAND_OVER);

    assert.equal(refused.isError, true);
    assert.match(refused.text, /approval is auto, so the built branch goes to review, not to a person/);
    assert.deepEqual(tasks, []);
  });

  it("is settled by the hand-off to review, which gets the build's note, with no person's task or worktree hold", async () => {
    const recorded = recordingDb();
    const writer = await builtAutoRun(recorded);
    const tasks: CreatedTask[] = [];

    await handOffToolOf(writer, tasks).handler(TO_REVIEW);
    await writer.commit(targetOf(recorded, tasks));

    assert.equal(sentOutput("build").content.handOver.itemId, "XT-7-002");
    assert.equal(sentOutput("hand-over-note").taskId, "XT-7-002");
    assert.match(String(sentOutput("hand-over-note").block), /\*\*Worktree:\*\* `[^`]+`\.\n/);
    assert.match(String(sentOutput("hand-over-note").block), /\*\*Title:\*\* Archive expired orders/);
    assert.deepEqual(recorded.held, []);
    assert.equal(writer.settlement(), null);
  });

  it("is missing the review hand-off while the run made none", async () => {
    const recorded = recordingDb();
    const writer = await builtAutoRun(recorded);

    await writer.commit(targetOf(recorded, []));

    assert.deepEqual(writer.settlement(), { kind: "missing", output: "the hand-off to review (hand_off to review, intent continue)" });
  });

  it("outside a flow, refuses the person's task until the review is handed off and it waits for it", async () => {
    const writer = await builtAutoRun(recordingDb(), AFTER_REVIEW);
    const tasks: CreatedTask[] = [];
    const tool = handOffToolOf(writer, tasks);

    const tooEarly = await tool.handler(HAND_OVER);

    await tool.handler(TO_REVIEW);

    const notWaiting = await tool.handler(HAND_OVER);

    assert.match(tooEarly.text, /the person publishes after the review/);
    assert.match(notWaiting.text, /the person publishes after the review/);
    assert.equal(tasks.length, 1);
  });

  it("outside a flow, is settled by the review and the person's task after it, which gets the note and the worktree hold", async () => {
    const recorded = recordingDb();
    const writer = await builtAutoRun(recorded, AFTER_REVIEW);
    const tasks: CreatedTask[] = [];
    const tool = handOffToolOf(writer, tasks);

    await tool.handler(TO_REVIEW);
    await tool.handler({ ...HAND_OVER, depends_on: ["new:1"] });
    await writer.commit(targetOf(recorded, tasks));

    assert.deepEqual(tasks.map((task) => [task.assignee, task.dependsOn]), [["review", []], ["user", ["new:1"]]]);
    assert.equal(sentOutput("build").content.handOver.itemId, "XT-7-003");
    assert.equal(sentOutput("hand-over-note").taskId, "XT-7-003");
    assert.match(String(sentOutput("hand-over-note").block), /kept for this task until it closes/);
    assert.deepEqual(recorded.held.map((hold) => hold.path), [WORKTREE]);
    assert.equal(writer.settlement(), null);
  });

  it("outside a flow, still owes the person's task when only the review was handed off", async () => {
    const recorded = recordingDb();
    const writer = await builtAutoRun(recorded, AFTER_REVIEW);
    const tasks: CreatedTask[] = [];

    await handOffToolOf(writer, tasks).handler(TO_REVIEW);
    await writer.commit(targetOf(recorded, tasks));

    assert.match(JSON.stringify(writer.settlement()), /hand_off to a person/);
  });

  it("counts an earlier run's review on a re-run and refuses a second one", async () => {
    const recorded = recordingDb();
    const writer = await builtAutoRun(recorded, { ...AUTO, handOver: { ...AUTO.handOver, handedOn: new Map([["review", "XT-7-009"]]) } });
    const tasks: CreatedTask[] = [];

    const second = await handOffToolOf(writer, tasks).handler(TO_REVIEW);

    await writer.commit(targetOf(recorded, tasks));

    assert.match(second.text, /already handed the work to review \(XT-7-009\)/);
    assert.equal(sentOutput("build").content.handOver.itemId, "XT-7-009");
    assert.equal(writer.settlement(), null);
  });

  it("blocks a task without a PBI whose run requires a review, before it starts", async () => {
    const task = { id: "XT-001", pbiId: null, parentId: "DT-001", data: { runConfig: { mustHandOff: ["review"] } } } as never;

    const problem = await writerOverPlans([{ id: 3, version: 1 }]).inputProblem(task);

    assert.match(problem ?? "", /requires a hand-off to review, but a review reads a PBI's work branch/);
  });

  it("lets a run with approval ask hand the branch to a person", async () => {
    const writer = writerWith(recordingDb().db, APPROVED);
    const tasks: CreatedTask[] = [];

    await writer.contextBlocks(TASK);
    await handOffToolOf(writer, tasks).handler(HAND_OVER);

    assert.equal(tasks.length, 1);
  });
});

// A database whose latest-plan query answers with the given rows.
function planDb(rows: unknown[]): PowerLoomDb {
  return { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }) } as unknown as PowerLoomDb;
}

function writerOverPlans(rows: unknown[]): ImplementationWriter {
  return new ImplementationWriter({ deps: { db: planDb(rows) } } as unknown as TaskContext);
}

describe("ImplementationWriter on a hot-fix whose base nobody said", () => {
  it("asks a person for the base from code and the task waits for that question, building nothing", async () => {
    const asking = fakePowerLoom({ results: [{ ids: ["Q-7-004"], created: [true] }] });
    const db = { select: () => ({ from: () => ({ where: async () => [] }) }) } as unknown as PowerLoomDb;
    const held: PreparedImplementation = { ...BLOCKED, outcome: { kind: "blocked", reason: "The work branch has no base." }, hold: { kind: "base-question", reason: "PBI-7 is a hot-fix." } };
    const writer = new ImplementationWriter({ deps: { db, powerloomUrl: "http://powerloom.test" } } as unknown as TaskContext, () => SOURCE, async () => held);

    globalThis.fetch = asking.fetcher;

    try {
      await writer.contextBlocks(TASK, { runId: 12 } as never);
    } finally {
      globalThis.fetch = powerloom.fetcher;
    }

    assert.equal(asking.steps.length, 1);
    assert.deepEqual(writer.settlement(), { kind: "waits", ids: ["Q-7-004"], reason: "It waits for the hot-fix's base branch" });
    assert.equal(await writer.workspace(TASK), null);
  });
});

describe("ImplementationWriter inputProblem", () => {
  it("blocks a task that builds nothing: no PBI and no task it came from, before a run starts", async () => {
    const problem = await writerOverPlans([]).inputProblem({ id: "XT-001", pbiId: null, parentId: null } as never);

    assert.match(problem ?? "", /builds the approved plan of a PBI or of a task, and this task has neither/);
  });

  it("blocks a task of a PBI that has no stored plan yet, and says what to do", async () => {
    const problem = await writerOverPlans([]).inputProblem({ id: "XT-7-001", pbiId: 7, parentId: null } as never);

    assert.match(problem ?? "", /the work has no plan to build yet\. Run a Plan task on it and have a person review it, then Continue./);
  });

  it("lets a task of a PBI with a stored plan start (its review is the run's own check)", async () => {
    assert.equal(await writerOverPlans([{ id: 3, version: 1 }]).inputProblem({ id: "XT-7-001", pbiId: 7, parentId: null } as never), null);
  });
});
