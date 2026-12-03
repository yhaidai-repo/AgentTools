import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { repo, type PowerLoomDb } from "@powerloom/db";
import type { ActionContext } from "../models/ActionContext";
import { actionToolName } from "../actionToolName";
import { P1_NOTE } from "../testSuite/p1NoteFixture";
import { testSuiteBlock } from "../testSuite/taskInput";
import { addTestCaseAction } from "./addTestCaseAction";
import { createTaskAction } from "./createTaskAction";
import { saveScheduleAction } from "./saveScheduleAction";
import { testSuiteOfDescription } from "../testSuite/taskInput";
import { ACTIONS } from "./actionRegistry";
import { checkTestSuiteAction } from "./checkTestSuiteAction";
import { readTestSuiteAction } from "./readTestSuiteAction";
import { retireTestCaseAction } from "./retireTestCaseAction";
import { updateTestCaseAction } from "./updateTestCaseAction";

const FLOW_NOTE = "---\nrepo: AgentTools\nfeature: flow\nfeature_notes: []\n---\n### CASE-004 Open the flow\n> **Draft** · agent · Created: 2026-12-04\n- Criterion: The flow opens\n- Source: [[gone-note]] § x\n- Data: none\n- Steps:\n  1. Open\n- Expected: opens\n- Last result: none\n";

// The catalogue's AgentTools-flow keeps its cases under the folder key AgentTools (user decision 2026-12-03).
function dbWithRepos(): PowerLoomDb {
  const vaults = [{ name: "work", removedAt: null }];
  const repos = [{ name: "AgentTools-flow", folder: "AgentTools" }, { name: "Orders", folder: null }];

  return { select: () => ({ from: (table: unknown) => ({ where: async () => (table === repo ? repos : vaults) }) }) } as unknown as PowerLoomDb;
}

async function withVault(test: (context: ActionContext) => Promise<void>, extra: Partial<ActionContext> = {}): Promise<void> {
  const parent = await mkdtemp(join(tmpdir(), "test-suite-actions-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(parent, "work", "test-cases", "AgentTools"), { recursive: true });
  await mkdir(join(parent, "work", "adoa"), { recursive: true });
  await writeFile(join(parent, "work", "test-cases", "AgentTools", "autotest.md"), P1_NOTE);
  await writeFile(join(parent, "work", "test-cases", "AgentTools", "flow.md"), FLOW_NOTE);
  await writeFile(join(parent, "work", "adoa", "feature-note.md"), "# Feature");
  process.env.VAULTS_DIR = parent;

  try {
    await test({ db: dbWithRepos(), ...extra } as unknown as ActionContext);
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(parent, { recursive: true, force: true });
  }
}

describe("the testSuite tools", () => {
  it("are MCP tools: the readers read-only, the writers not", () => {
    const effects = Object.fromEntries(ACTIONS.filter((action) => action.name.startsWith("testSuite.")).map((action) => [actionToolName(action.name), action.effect ?? "write"]));

    assert.deepEqual(effects, { testSuite_add: "write", testSuite_update: "write", testSuite_retire: "write", testSuite_check: "read", testSuite_read: "read" });
  });
});

describe("testSuite.read", () => {
  it("resolves a repo's catalogue name to its folder key and answers features and open cases", async () => {
    await withVault(async (context) => {
      const result = await readTestSuiteAction.run(context, { vault: "work", repos: ["AgentTools-flow"] });

      assert.ok(result.ok);
      assert.deepEqual(result.value.paths, ["test-cases/AgentTools/autotest.md", "test-cases/AgentTools/flow.md"]);
      assert.deepEqual(result.value.cases.map((testCase) => [testCase.id, testCase.status]), [["CASE-001", "Active"], ["CASE-002", "Active"], ["CASE-004", "Draft"]]);
      assert.deepEqual(result.value.features.map((feature) => [feature.feature, feature.active, feature.draft, feature.retired]), [["autotest", 2, 0, 1], ["flow", 0, 1, 0]]);
      assert.equal(result.value.text, undefined);
    });
  });

  it("narrows by feature, status and last result, and gives nothing for a repo with no folder", async () => {
    await withVault(async (context) => {
      const retired = await readTestSuiteAction.run(context, { vault: "work", repos: ["AgentTools-flow"], status: "retired" });
      const never = await readTestSuiteAction.run(context, { vault: "work", repos: ["AgentTools-flow"], features: ["flow"], lastResult: "never", status: "all" });
      const none = await readTestSuiteAction.run(context, { vault: "work", repos: ["Orders"] });

      assert.deepEqual(retired.ok && retired.value.cases.map((testCase) => testCase.id), ["CASE-003"]);
      assert.deepEqual(never.ok && never.value.cases.map((testCase) => testCase.id), ["CASE-004"]);
      assert.deepEqual(none.ok && none.value.paths, []);
    });
  });

  it("reads, in a run, the repo of the task's suite input without naming vault or repos, as text with each case's version", async () => {
    const task = { body: `Replay autotest.${testSuiteBlock({ mode: "regression", repo: "AgentTools-flow", features: [], notes: [], build: "" })}` };
    const callingRun = { task, openedRepos: () => ["Orders"] };

    await withVault(async (context) => {
      const result = await readTestSuiteAction.run(context, { features: ["autotest"] });

      assert.ok(result.ok);
      assert.deepEqual(result.value.cases.map((testCase) => testCase.id), ["CASE-001", "CASE-002"]);
      assert.match(result.value.text ?? "", /Version of CASE-001: 4a46048a2099/);
      assert.doesNotMatch(result.value.text ?? "", /CASE-004/);
    }, { sessionVault: "work", callingRun } as unknown as Partial<ActionContext>);
  });

  it("asks for the vault when a call names none and has no session", async () => {
    await withVault(async (context) => {
      assert.deepEqual(await readTestSuiteAction.run(context, { repos: ["Orders"] }), { ok: false, error: "Name the vault." });
    });
  });
});

describe("testSuite.check", () => {
  it("checks the repo's notes: missing sources and feature notes, never-run Active cases, features without notes", async () => {
    await withVault(async (context) => {
      const result = await checkTestSuiteAction.run(context, { vault: "work", repo: "AgentTools-flow" });

      assert.ok(result.ok);
      assert.equal(result.value.repo, "AgentTools");
      assert.deepEqual(result.value.missingSources, [{ id: "CASE-004", note: "gone-note" }]);
      assert.deepEqual(result.value.missingFeatureNotes, [{ feature: "autotest", path: "adoa/autotest/note.md" }]);
      assert.deepEqual(result.value.neverRun.map((item) => item.id), ["CASE-002"]);
      assert.deepEqual(result.value.featuresWithoutNotes, ["flow"]);
    });
  });

  it("refuses a repo with no test cases", async () => {
    await withVault(async (context) => {
      assert.deepEqual(await checkTestSuiteAction.run(context, { vault: "work", repo: "Orders" }), { ok: false, error: "work has no test cases for Orders." });
    });
  });
});

describe("testSuite.add, update and retire", () => {
  it("pass the repo as the catalogue names it, and what they were given, to the API's port", async () => {
    const calls: unknown[] = [];
    const changed = async (...args: unknown[]) => { calls.push(args); return { ok: true as const, value: { path: "test-cases/AgentTools/flow.md", id: "CASE-005", change: "added" } }; };
    const context = { powerloom: { addTestCase: changed, updateTestCase: changed, retireTestCase: changed } } as unknown as ActionContext;
    const input = { vault: "work", repo: "AgentTools-flow", feature: "flow", title: "T", criterion: "C", source: "S", steps: ["one"], expected: "E" };

    await addTestCaseAction.run(context, input);
    await updateTestCaseAction.run(context, { vault: "work", repo: "AgentTools-flow", id: "CASE-005", activate: true, changeReason: "approved" });
    await retireTestCaseAction.run(context, { vault: "work", repo: "AgentTools-flow", id: "CASE-005", reason: "gone", replacedBy: "CASE-006" });

    assert.deepEqual(calls, [
      ["work", { repo: "AgentTools-flow", feature: "flow", title: "T", criterion: "C", source: "S", steps: ["one"], expected: "E" }],
      ["work", { repo: "AgentTools-flow", id: "CASE-005", activate: true, changeReason: "approved" }],
      ["work", { repo: "AgentTools-flow", id: "CASE-005", reason: "gone", replacedBy: "CASE-006" }],
    ]);
  });

  it("check their inputs: a case id, a feature slug and one-line fields", () => {
    const valid = { vault: "work", repo: "Orders", feature: "flow", title: "T", criterion: "C", source: "S", steps: ["one"], expected: "E" };

    assert.equal(addTestCaseAction.input.safeParse(valid).success, true);
    assert.equal(addTestCaseAction.input.safeParse({ ...valid, feature: "Flow Area" }).success, false);
    assert.equal(addTestCaseAction.input.safeParse({ ...valid, steps: [] }).success, false);
    assert.equal(addTestCaseAction.input.safeParse({ ...valid, title: "two\nlines" }).success, false);
    assert.equal(updateTestCaseAction.input.safeParse({ vault: "work", repo: "Orders", id: "RV-001", changeReason: "x" }).success, false);
    assert.equal(retireTestCaseAction.input.safeParse({ vault: "work", repo: "Orders", id: "CASE-001", reason: "x" }).success, true);
  });
});

describe("a test task's suite input", () => {
  const suite = { mode: "regression", repo: "AgentTools-flow", features: ["autotest"], notes: [], build: "" };

  it("becomes the test-suite block of a new task's description", async () => {
    const created: { description: string }[] = [];
    const context = { powerloom: { createTask: async (task: { description: string }) => { created.push(task); return { ok: true as const, value: { id: "TT-1", pbiId: null } }; } } } as unknown as ActionContext;
    const input = createTaskAction.input.parse({ vault: "work", type: "test", title: "Replay autotest", description: "Replay the feature.", testSuite: suite });
    const result = await createTaskAction.run(context, input);

    assert.equal(result.ok, true);
    assert.deepEqual(testSuiteOfDescription(created[0].description), suite);
    assert.match(created[0].description, /^Replay the feature./);
  });

  it("is refused for a task of another type, and is kept by a saved schedule", async () => {
    const saved: { description: string }[] = [];
    const context = { db: {}, powerloom: { saveSchedule: async (schedule: { description: string }) => { saved.push(schedule); return { ok: true as const, value: { id: 1, name: "n", cron: "0 2 * * *", enabled: true } }; } } } as unknown as ActionContext;
    const wrongType = createTaskAction.input.parse({ vault: "work", type: "research", title: "T", description: "D", testSuite: suite });
    const schedule = saveScheduleAction.input.parse({ vault: "work", name: "Nightly", cron: "0 2 * * *", type: "test", description: "Replay.", testSuite: suite });

    assert.equal((await createTaskAction.run(context, wrongType)).ok, false);
    assert.equal((await saveScheduleAction.run(context, schedule)).ok, true);
    assert.deepEqual(testSuiteOfDescription(saved[0].description), suite);
  });
});
