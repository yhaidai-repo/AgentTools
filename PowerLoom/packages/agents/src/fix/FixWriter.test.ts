import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { pullRequest, reviewComment, workItem, type localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { TaskContext } from "../models/TaskContext";
import type { RunWorktreeSlot } from "../sandbox/models/RunWorktreeSlot";
import { grantedWriters } from "../toolset/AgentToolset";
import { FixWriter } from "./FixWriter";
import { fixNoteOf } from "./fixNote";
import { FIX_TEXT_CAP, fixBlock } from "./fixBlock";
import { createFixTools } from "./fixTools";

type ItemRow = typeof localItem.$inferSelect;

const NOTE = ["Fix the open review comments of PR 6322.", "", "<!-- review-fix pr=6322 comments=RC-6322-001,RC-6322-002 -->"].join("\n");
const TASK = { id: "XT-7-001", kind: "fix", vault: "work", pbiId: 7, body: NOTE, data: null } as unknown as ItemRow;
const PR = { id: 6322, title: "Archive expired orders", repoName: "Orders", sourceRef: "refs/heads/feature/archive" };
const REPO = { id: "r1", name: "Orders", remoteUrl: "https://example.com/orders.git", defaultBranch: "main", enabled: true };

type RepoCalls = { acquired: string[][]; resolved: string[][]; released: string[][] };

const COMMENTS = [
  { id: "RC-6322-001", status: "answered", filePath: "src/Archive.cs", startLine: 12, endLine: 14, severity: "major", bodyMd: "Filter in SQL.\nNot in memory.", answerMd: "Agreed, fix it." },
  { id: "RC-6322-002", status: "open", filePath: "src/Archive.cs", startLine: 30, endLine: 30, severity: "nit", bodyMd: "Rename `x`.", answerMd: null },
];

// The where conditions of the comment reads, to check what the run asks the database for.
const CONDITIONS: unknown[] = [];

const PLACE = { prId: 6322, prTitle: "Archive", entryIds: ["RC-6322-001"], workspace: { repo: { name: "Orders", remoteUrl: "x", defaultBranch: "main" }, branch: "feature/archive", baseBranch: "feature/archive", gsd: false } };

function contextOf(options: { pr?: typeof PR | null; repos?: unknown[]; fetchError?: string; acquireError?: string; comments?: unknown[]; workItems?: unknown[] } = {}): { context: TaskContext; calls: RepoCalls } {
  const calls: RepoCalls = { acquired: [], resolved: [], released: [] };
  const pr = options.pr === undefined ? PR : options.pr;
  const rowsOf = (table: unknown) => (table === pullRequest ? (pr ? [pr] : []) : table === reviewComment ? (options.comments ?? COMMENTS) : table === workItem ? (options.workItems ?? []) : (options.repos ?? [REPO]));
  const db = { select: () => ({ from: (table: unknown) => ({ where: (condition?: unknown) => { if (table === reviewComment) CONDITIONS.push(condition); return Object.assign(Promise.resolve(rowsOf(table)), { orderBy: async () => rowsOf(table) }); } }) }) };
  const repoCache = {
    acquire: async (repos: { name: string }[]) => { calls.acquired.push(repos.map((repo) => repo.name)); if (options.acquireError) throw new Error(options.acquireError); return {}; },
    release: (repos: { name: string }[]) => { calls.released.push(repos.map((repo) => repo.name)); },
    refs: { resolve: async (repo: string, ref: string) => { calls.resolved.push([repo, ref]); if (options.fetchError) throw new Error(options.fetchError); return { ref, commit: "abc" }; } },
  };

  return { context: { agent: AGENT_DEFAULTS.find((agent) => agent.id === "implementation")!, deps: { db, repoCache } } as unknown as TaskContext, calls };
}

describe("a fix task's place", () => {
  it("is a worktree of the pull request's source branch, taken from that branch, with no GSD and no plan to find", async () => {
    const { context, calls } = contextOf();
    const writer = new FixWriter(context);

    assert.equal(await writer.inputProblem(TASK), null);

    const workspace = await writer.workspace(TASK);

    assert.deepEqual([workspace?.workspace.branch, workspace?.workspace.baseBranch, workspace?.workspace.gsd, workspace?.workspace.repo.name], ["feature/archive", "feature/archive", false, "Orders"]);
    assert.equal(workspace?.workspace.followsRemote, true);
    assert.deepEqual(calls.resolved, [["Orders", "feature/archive"]]);
    assert.deepEqual(calls.released, [["Orders"]]);

    const [block] = await writer.contextBlocks(TASK);

    assert.match(block, /Branch: feature\/archive \(the PR's source branch, as it is on the remote\); commit locally only, never push\./);
    assert.match(block, /one commit for the task, never one per comment or work item, .*no Co-Authored-By trailer/);
    assert.match(block, /Comments \(2\), each with its place, the issue and the person's answer:/);
    assert.match(block, /RC-6322-001 · major · src\/Archive\.cs L12-14\nIssue: Filter in SQL\.\nNot in memory\.\nAnswer: Agreed, fix it\./);
    assert.match(block, /RC-6322-002 · nit · src\/Archive\.cs L30-30\nIssue: Rename `x`\.\nAnswer: none/);
    assert.match(block, /no plan and no GSD/);
  });

  it("never pushes: the implementation policy that refuses the ship step guards its tool calls", async () => {
    const workspace = await new FixWriter(contextOf().context).workspace(TASK);
    const decision = workspace!.toolPolicy({ name: "Skill", input: { skill: "gsd-ship" } } as never);

    assert.equal((decision as { allow: boolean }).allow, false);
  });

  it("is refused with the reason, fail closed, when the branch can't be fetched, the PR or its repo is gone or the note names no review", async () => {
    const fetchFailed = contextOf({ fetchError: "fatal: couldn't find remote ref refs/heads/feature/archive\nmore" });
    const problems = await Promise.all([
      new FixWriter(fetchFailed.context).inputProblem(TASK),
      new FixWriter(contextOf({ pr: null }).context).inputProblem(TASK),
      new FixWriter(contextOf({ repos: [] }).context).inputProblem(TASK),
      new FixWriter(contextOf().context).inputProblem({ ...TASK, body: "Fix things by hand." }),
    ]);

    assert.match(problems[0] ?? "", /^The pull request's source branch feature\/archive can't be fetched from Orders: fatal: couldn't find remote ref refs\/heads\/feature\/archive\. Nothing was changed\.$/);
    assert.match(problems[1] ?? "", /Pull request 6322 is not in PowerLoom any more/);
    assert.match(problems[2] ?? "", /Orders, the repo of pull request 6322, is disabled in Settings or not in the vault's catalogue/);
    assert.match(problems[3] ?? "", /isn't a review's fix task/);
    assert.deepEqual(fetchFailed.calls.released, [["Orders"]]);

    const acquireFailed = contextOf({ acquireError: "clone failed" });

    assert.match((await new FixWriter(acquireFailed.context).inputProblem(TASK)) ?? "", /can't be fetched from Orders: clone failed\. Nothing was changed\./);
    assert.deepEqual(acquireFailed.calls.released, []);
    assert.equal(await new FixWriter(fetchFailed.context).workspace(TASK), null);
    assert.deepEqual(await new FixWriter(fetchFailed.context).contextBlocks(TASK), []);
  });
});

describe("a fix task's note", () => {
  it("names the review and its comments by the marker on its last line, and nothing for a note without one", () => {
    assert.deepEqual(fixNoteOf(NOTE), { prId: 6322, entryIds: ["RC-6322-001", "RC-6322-002"] });
    assert.deepEqual(fixNoteOf(`${NOTE}\nComment text: <!-- review-fix pr=1 comments=RC-1-001 -->\n${NOTE.split("\n").at(-1)}`)?.prId, 6322);
    assert.equal(fixNoteOf("Fix it."), null);
    assert.equal(fixNoteOf(null), null);
  });

  it("is told to the agent with the place", () => {
    assert.match(fixBlock(PLACE, [COMMENTS[0]]), /^<fix-task>\nPull request 6322 "Archive"/);
  });

  it("gives the run every comment in full, however many, so the result can answer each id; one the review lost is named", () => {
    const ids = Array.from({ length: 60 }, (_, index) => `RC-6322-${String(index + 1).padStart(3, "0")}`);
    const many = ids.map((id) => ({ id, status: "open", filePath: "src/A.cs", startLine: 1, endLine: 1, severity: "minor", bodyMd: `Issue of ${id} ${"long ".repeat(200)}`, answerMd: `Answer to ${id}` }));
    const block = fixBlock({ ...PLACE, entryIds: [...ids, "RC-6322-999"] }, many);

    ids.forEach((id) => assert.ok(block.includes(`${id} · minor · src/A.cs L1-1\nIssue: Issue of ${id} ${"long ".repeat(200)}\nAnswer: Answer to ${id}`)));
    assert.match(block, /RC-6322-999 · no longer in the review: report it not fixed, saying so/);
    assert.match(block, /Comments \(61\)/);
  });

  it("labels a comment the review settled since the task was made, and cuts a text past the cap so the block stays bounded", () => {
    const settled = { ...COMMENTS[0], status: "withdrawn", bodyMd: "z".repeat(FIX_TEXT_CAP + 500), answerMd: "a".repeat(FIX_TEXT_CAP) };
    const block = fixBlock({ ...PLACE, entryIds: ["RC-6322-001", "RC-6322-002"] }, [settled, COMMENTS[1]]);

    assert.match(block, /RC-6322-001 · major · src\/Archive\.cs L12-14 · withdrawn since the task was made: report it not fixed, saying so\n/);
    assert.ok(block.includes(`Issue: ${"z".repeat(FIX_TEXT_CAP)}…\n`));
    assert.ok(block.includes(`Answer: ${"a".repeat(FIX_TEXT_CAP)}\n`));
    assert.doesNotMatch(block, /RC-6322-002 · nit · src\/Archive\.cs L30-30 · /);
  });

  it("asks the database only for this review's comments by the task's ids, and is refused when none of them is left", async () => {
    CONDITIONS.length = 0;

    const writer = new FixWriter(contextOf().context);

    assert.equal(await writer.inputProblem(TASK), null);

    const { sql, params } = new PgDialect().sqlToQuery(CONDITIONS[0] as never);

    assert.match(sql, /"review_comment"\."pr_id" = \$1 and "review_comment"\."id" in \(\$2, \$3\)/);
    assert.deepEqual(params, [6322, "RC-6322-001", "RC-6322-002"]);

    const gone = new FixWriter(contextOf({ comments: [] }).context);

    assert.match((await gone.inputProblem(TASK)) ?? "", /^None of the task's comments is in the review, and none of its work items is in PowerLoom, so there is nothing to fix\.$/);
    assert.equal(await gone.workspace(TASK), null);
  });

  it("reads the comments from the database in the task's order", async () => {
    const writer = new FixWriter(contextOf({ comments: [COMMENTS[1], COMMENTS[0]] }).context);

    await writer.inputProblem(TASK);

    assert.match((await writer.contextBlocks(TASK))[0], /RC-6322-001 · major[^]*RC-6322-002 · nit/);
  });
});

describe("a fix task's linked work items", () => {
  const linkedNote = "<!-- review-fix pr=6322 comments=RC-6322-001,WI-26301,WI-26302,WI-26303 -->";
  const task = { ...TASK, body: linkedNote } as ItemRow;
  const bug = { adoId: 26301, type: "Bug", title: "Archive crashes", adoState: "New", pipelineStatus: "new", descriptionMd: "Press archive.\n\n#### Repro steps\n\nTwice.", acceptanceCriteriaMd: "It archives." };
  const closed = { adoId: 26302, type: "Task", title: "[BUG] Old", adoState: "Done", pipelineStatus: "closed", descriptionMd: null, acceptanceCriteriaMd: null };

  it("are in the run's block with their title and description with the repro steps, one closed or gone since labelled", async () => {
    const writer = new FixWriter(contextOf({ comments: [COMMENTS[0]], workItems: [closed, bug] }).context);

    assert.equal(await writer.inputProblem(task), null);

    const [block] = await writer.contextBlocks(task);

    assert.match(block, /Comments \(1\)[^]*Work items linked in the pull request's comments \(3\)/);
    assert.match(block, /WI-26301 · Bug · New\nTitle: Archive crashes\nDescription: Press archive\.\n\n#### Repro steps\n\nTwice\.\nAcceptance criteria: It archives\./);
    assert.match(block, /WI-26302 · Task · Done · closed since the task was made: report it not fixed, saying so\nTitle: \[BUG\] Old\nDescription: none/);
    assert.match(block, /WI-26303 · no longer in PowerLoom: report it not fixed, saying so/);
  });

  it("are enough for a task with no comment left, and the result reports each one", async () => {
    const writer = new FixWriter(contextOf({ comments: [], workItems: [bug] }).context);

    assert.equal(await writer.inputProblem({ ...task, body: "<!-- review-fix pr=6322 comments=WI-26301 -->" } as ItemRow), null);

    const saved = await writer.tools(null as never)[0].handler({ summary: "Guards the archive.", comments: [{ comment_id: "WI-26301", status: "fixed", reason: "commit abc" }] });

    assert.equal(saved.isError, undefined);
    assert.deepEqual(await writer.commit({} as never), ["WI-26301 fixed: commit abc"]);
  });
});

describe("write_fix_result", () => {
  async function started() {
    const writer = new FixWriter(contextOf().context);

    await writer.inputProblem(TASK);

    return { writer, tool: writer.tools(null as never)[0] };
  }

  it("takes each comment of the task once, fixed or not fixed with the reason, and the answers are the run's outputs", async () => {
    const { writer, tool } = await started();

    assert.match(writer.completionProblem() ?? "", /Call write_fix_result first, then write_result. It takes every comment and work item of the task, each fixed or not fixed with why./);
    assert.equal(writer.settlement()?.kind, "missing");

    const saved = await tool.handler({ summary: "Filters in SQL now.", comments: [{ comment_id: "RC-6322-001", status: "fixed", reason: "src/Archive.cs:12, commit abc" }, { comment_id: "RC-6322-002", status: "not_fixed", reason: "the person's answer: leave the name" }] });

    assert.equal(saved.isError, undefined);
    assert.equal(writer.completionProblem(), null);
    assert.equal(writer.settlement(), null);
    assert.deepEqual(await writer.commit({} as never), ["RC-6322-001 fixed: src/Archive.cs:12, commit abc", "RC-6322-002 not fixed: the person's answer: leave the name"]);
  });

  it("refuses a result that misses a comment, names one the task doesn't have or answers one twice", async () => {
    const { writer, tool } = await started();
    const fixed = (id: string) => ({ comment_id: id, status: "fixed" as const, reason: "done" });

    assert.match((await tool.handler({ summary: "s", comments: [fixed("RC-6322-001")] })).text, /no answer for RC-6322-002/);
    assert.match((await tool.handler({ summary: "s", comments: [fixed("RC-6322-001"), fixed("RC-6322-002"), fixed("RC-1-001")] })).text, /RC-1-001 isn't a comment or work item of this task/);
    assert.match((await tool.handler({ summary: "s", comments: [fixed("RC-6322-001"), fixed("RC-6322-001"), fixed("RC-6322-002")] })).text, /RC-6322-001 answered twice/);
    assert.match(writer.completionProblem() ?? "", /write_fix_result/);
  });

  describe("the run's one commit (KI-023)", () => {
    async function startedIn(slot: RunWorktreeSlot) {
      const { context } = contextOf();
      const writer = new FixWriter({ ...context, deps: { ...context.deps, runWorktree: slot } } as TaskContext);

      await writer.inputProblem(TASK);

      return writer.tools(null as never)[0];
    }

    const answers = [{ comment_id: "RC-6322-001", status: "fixed" as const, reason: "src/Archive.cs:12" }, { comment_id: "RC-6322-002", status: "not_fixed" as const, reason: "the person's answer: leave the name" }];

    it("names one commit `#<pbi> <commit_summary>` for the whole task once the result is saved", async () => {
      const slot: RunWorktreeSlot = { current: null };
      const saved = await (await startedIn(slot)).handler({ summary: "Filters in SQL now.", commit_summary: "Filter archived orders in SQL", comments: answers });

      assert.equal(slot.handOverCommit, "#7 Filter archived orders in SQL");
      assert.match(saved.text, /PowerLoom folds the run's commits into one commit: #7 Filter archived orders in SQL\./);
    });

    it("names the fixed comments when no commit summary is given, says when none was fixed, and names no commit for a refused result", async () => {
      const named: RunWorktreeSlot = { current: null };
      const noneFixed: RunWorktreeSlot = { current: null };
      const refused: RunWorktreeSlot = { current: null };
      const notFixed = answers.map((entry) => ({ ...entry, status: "not_fixed" as const }));

      await (await startedIn(named)).handler({ summary: "s", comments: answers });
      await (await startedIn(noneFixed)).handler({ summary: "s", comments: notFixed });
      await (await startedIn(refused)).handler({ summary: "s", comments: [answers[0]] });

      assert.equal(named.handOverCommit, "#7 Fix review comments RC-6322-001");
      assert.equal(noneFixed.handOverCommit, "#7 Review comments RC-6322-001, RC-6322-002: none fixed");
      assert.equal(refused.handOverCommit, undefined);
    });

    it("names the fixed comments and work items by kind in the default summary", async () => {
      const asked: string[] = [];
      const [tool] = createFixTools({ result: null }, () => ["RC-6322-001", "WI-26301"], (summary) => {
        asked.push(summary);

        return null;
      });
      const fixed = (id: string) => ({ comment_id: id, status: "fixed" as const, reason: "done" });

      await tool.handler({ summary: "s", comments: [fixed("RC-6322-001"), fixed("WI-26301")] });
      await tool.handler({ summary: "s", comments: [{ ...fixed("RC-6322-001"), status: "not_fixed" as const }, { ...fixed("WI-26301"), status: "not_fixed" as const }] });

      assert.deepEqual(asked, ["Fix review comments RC-6322-001 and work items WI-26301", "Review comments RC-6322-001 and work items WI-26301: none fixed"]);
    });
  });
});

describe("which writer the implementation agent's grant gives", () => {
  const context = { agent: AGENT_DEFAULTS.find((agent) => agent.id === "implementation")!, deps: {} } as unknown as TaskContext;

  it("is the fix writer for a fix task and the plan's build for an implement task", () => {
    const names = (kind: string) => grantedWriters(context, { id: "XT-7-001", kind, pbiId: 7 } as ItemRow).map((writer) => writer.constructor.name);

    assert.deepEqual(names("fix"), ["FixWriter"]);
    assert.deepEqual(names("implement"), ["ImplementationWriter"]);
  });

  it("is taken by the implementation agent, and the fix action is one a person creates", () => {
    assert.deepEqual(AGENT_DEFAULTS.find((agent) => agent.id === "implementation")!.handles, ["implement", "fix"]);
  });
});
