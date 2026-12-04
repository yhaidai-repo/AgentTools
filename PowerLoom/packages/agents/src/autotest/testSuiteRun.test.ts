import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { repo, type PowerLoomDb } from "@powerloom/db";
import { ReadLog } from "../evidence/ReadLog";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import type { SuiteReport } from "../testSuite/reportWithSuite";
import { reportWithSuite } from "../testSuite/reportWithSuite";
import { NOTE, NOTE_PATH, blockOf, reportOf, stateOf, taskWith } from "../testSuite/suiteTestFixtures";
import { AutotestWriter } from "./AutotestWriter";
import { renderTestReport } from "./renderTestReport";

let root = "";

before(async () => {
  root = await mkdtemp(join(tmpdir(), "suite-"));
  await mkdir(join(root, "test-cases", "AgentTools"), { recursive: true });
  await writeFile(join(root, NOTE_PATH), NOTE, "utf8");
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

// A db that knows one catalogue repo (AgentTools-flow, whose cases live under AgentTools) and no earlier report.
function suiteDb(): PowerLoomDb {
  const rows = (table: unknown) => (table === repo ? [{ name: "AgentTools-flow", folder: "AgentTools" }] : []);
  const select = (table: unknown) => ({ where: () => Object.assign(Promise.resolve(rows(table)), { orderBy: () => ({ limit: async () => [] }) }) });

  return { select: () => ({ from: select }) } as unknown as PowerLoomDb;
}

function writerOn(integrations: Record<string, boolean> = {}): AutotestWriter {
  const agent = { options: {}, capabilities: { integrations } };

  return new AutotestWriter({ deps: { db: suiteDb(), vaultRoot: "unused", docsRoot: root, docsVaultName: "personal" }, agent } as unknown as TaskContext);
}

function opened(...names: string[]): RepoAccess {
  return { isOn: true, repos: names.map((name) => ({ name, remoteUrl: "x", defaultBranch: "main" })), commits: Object.fromEntries(names.map((name) => [name, "0123456789abcdef"])), tools: [] };
}

const run = (repos: RepoAccess) => ({ runId: 5, repos, session: null as never });

describe("AutotestWriter's first message with a test suite", () => {
  it("lists the features of the run's repo when the task has no block, for a task without a PBI", async () => {
    const blocks = await writerOn({ readTestSuite: true }).contextBlocks(taskWith("Check the export"), run(opened("AgentTools-flow")));

    assert.match(blocks[0], /^Test this task: analyse/);
    assert.match(blocks[1], /<suite-features>[\s\S]*- AgentTools\/autotest: 2 Active, 1 Draft, 1 Retired/);
    assert.match(blocks[1], /testSuite_read/);
    assert.equal(blocks.length, 2);
  });

  it("lists nothing to read and says nothing is saved for a run that opened no repo", async () => {
    const blocks = await writerOn().contextBlocks(taskWith("Check the export"), run(opened()));

    assert.match(blocks[1], /none: this run has no repo/);
  });

  it("lists the block's cases and notes for a build run, and replaces the plan message for a regression", async () => {
    const build = await writerOn().contextBlocks(taskWith(blockOf({ mode: "build", features: ["autotest"] })), run(opened("AgentTools-flow")));
    const regression = await writerOn().contextBlocks(taskWith(blockOf({ mode: "regression" })), run(opened("AgentTools-flow")));

    assert.match(build.join("\n"), /<suite-cases>[\s\S]*CASE-001[\s\S]*CASE-002/);
    assert.equal(regression.length, 1);
    assert.match(regression[0], /^Regression: replay the saved Active test cases/);
    assert.match(regression[0], /<suite>\nMode: regression\nRepo: AgentTools-flow\nFeatures: every feature of the repo/);
    assert.match(regression[0], /<regression-batch>\nThis run replays 2 Active case\(s\); 0 more wait for the next run of this task; 1 Draft case\(s\) are skipped[\s\S]*### CASE-001[\s\S]*### CASE-004/);
    assert.doesNotMatch(regression[0], /CASE-002|CASE-003/);
  });

  it("blocks a task whose test-suite block is invalid before a run starts", () => {
    const bad = taskWith("x\n\n\x60\x60\x60test-suite\n{\"mode\":\"sideways\"}\n\x60\x60\x60");

    assert.match(writerOn().inputProblem(bad) ?? "", /^The test-suite block of the task's description is invalid/);
    assert.equal(writerOn().inputProblem(taskWith(blockOf({ mode: "build" }))), null);
  });

  it("has no settlement but the missing report before it wrote one, and offers write_test_report only", () => {
    const writer = writerOn();

    assert.deepEqual(writer.settlement(), { kind: "missing", output: "a test report (write_test_report)" });
    assert.deepEqual(writer.tools(new ReadLog("S0")).map((tool) => tool.name), ["write_test_report"]);
  });
});

describe("reportWithSuite", () => {
  const deps = { powerloomUrl: "http://pl", docsVaultName: "personal" };
  const commits = { "AgentTools-flow": "0123456789abcdef" };
  const answerOk = (async (_url: string, init: { body: string }) => new Response(JSON.stringify({ ids: (JSON.parse(init.body).cases as { id: string | null }[]).map((draft) => draft.id ?? "CASE-010"), refused: [], refusedResults: [] }), { status: 200 })) as unknown as typeof fetch;
  const regressionCase = (ref: string, title: string) => ({ ref, title, criterion: "c", steps: ["s"], data: "none", expected: "e", state: "planned" as const, blockedBy: null });
  const pass = (title: string) => ({ case: title, criterion: "c", verdict: "pass" as const, observed: "ok", artifacts: [], bug: null });

  async function stored(task: ReturnType<typeof taskWith>, state: ReturnType<typeof stateOf>, report: ReturnType<typeof reportOf>): Promise<SuiteReport> {
    return reportWithSuite(deps, { task, runId: 9, commits }, report, state, answerOk);
  }

  it("says a run with no repo saved nothing, and keeps its cases", async () => {
    const task = taskWith("x");
    const state = { ...stateOf(task, []), keys: [] };

    const { report } = await stored(task, state, reportOf({ cases: [regressionCase("agent", "A")] }));

    assert.deepEqual([report.suiteSaved, report.suiteProblem?.slice(0, 20), report.cases[0].suiteId], [false, "The run has no repo ", null]);
  });

  it("continues a regression: the report holds the earlier batch, and another batch follows while cases remain", async () => {
    const task = taskWith(blockOf({ mode: "regression" }));
    const first = await stored(task, stateOf(task, ["AgentTools-flow"], null, 1), reportOf({ cases: [regressionCase("CASE-001", "Open the list")], results: [pass("Open the list")] }));
    const second = await stored(task, stateOf(task, ["AgentTools-flow"], { id: "TR-1", report: first.report }, 1), reportOf({ cases: [regressionCase("CASE-004", "Filter by status")], results: [pass("Filter by status")] }));

    assert.equal(first.hasMoreBatches, true);
    assert.deepEqual([first.report.mode, first.report.suite?.remaining], ["regression", 1]);
    assert.equal(second.hasMoreBatches, false);
    assert.deepEqual(second.report.cases.map((planned) => planned.suiteId), ["AgentTools/CASE-001", "AgentTools/CASE-004"]);
    assert.deepEqual(second.report.results.map((result) => result.case), ["Open the list", "Filter by status"]);
  });

  it("does not continue a batch that only blocked or did not run its cases", async () => {
    const task = taskWith(blockOf({ mode: "regression" }));
    const blocked = { ...pass("Open the list"), verdict: "blocked" as const };

    const { hasMoreBatches } = await stored(task, stateOf(task, ["AgentTools-flow"], null, 1), reportOf({ cases: [regressionCase("CASE-001", "Open the list")], results: [blocked] }));

    assert.equal(hasMoreBatches, false);
  });

  it("renders the regression table and the suite changes in the report", async () => {
    const task = taskWith(blockOf({ mode: "regression" }));
    const { report } = await stored(task, stateOf(task), reportOf({ cases: [regressionCase("CASE-001", "Open the list"), regressionCase("CASE-004", "Filter by status")], results: [pass("Open the list"), { ...pass("Filter by status"), verdict: "fail", bug: "B-9" }] }));

    const text = renderTestReport(report, []);

    assert.match(text, /## Regression\n\n\| Feature \| Pass \| Fail \| Blocked \| Not run \|\n\|---\|---\|---\|---\|---\|\n\| autotest \| 1 \| 1 \| 0 \| 0 \|\n\nSkipped Draft cases: 1\nCases left for the next run: 0/);
    assert.match(text, /### 1\. Open the list \(CASE-001 · AgentTools\/CASE-001\)/);
  });

  it("lists an added case and a refusal under Suite changes", async () => {
    const task = taskWith("x");
    const refusing = (async (_url: string, init: { body: string }) => new Response(JSON.stringify({ ids: JSON.parse(init.body).cases.map((_: unknown, index: number) => (index === 0 ? "CASE-010" : null)), refused: [{ index: 1, reason: "a case needs its title" }], refusedResults: [] }), { status: 200 })) as unknown as typeof fetch;
    const planned = (title: string) => ({ ...regressionCase("agent", title), feature: "autotest", source: "PBI-5 AC 1" });

    const { report } = await reportWithSuite(deps, { task, runId: 9, commits }, reportOf({ cases: [planned("Fine"), planned("Broken")] }), stateOf(task), refusing);
    const text = renderTestReport(report, []);

    assert.match(text, /## Suite changes\n\n- added AgentTools\/CASE-010 "Fine"\n- refused "Broken": a case needs its title\nNot fully saved: "Broken": a case needs its title/);
    assert.equal(report.suiteSaved, false);
  });
});
