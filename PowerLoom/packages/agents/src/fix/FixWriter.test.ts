import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pullRequest, type localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { TaskContext } from "../models/TaskContext";
import { grantedWriters } from "../toolset/AgentToolset";
import { FixWriter } from "./FixWriter";
import { fixNoteOf } from "./fixNote";
import { fixBlock } from "./fixBlock";

type ItemRow = typeof localItem.$inferSelect;

const NOTE = ["Fix the open review comments of PR 6322.", "", "<!-- review-fix pr=6322 comments=RC-6322-001,RC-6322-002 -->"].join("\n");
const TASK = { id: "XT-7-001", kind: "fix", vault: "work", pbiId: 7, body: NOTE, data: null } as unknown as ItemRow;
const PR = { id: 6322, title: "Archive expired orders", repoName: "Orders", sourceRef: "refs/heads/feature/archive" };
const REPO = { id: "r1", name: "Orders", remoteUrl: "https://example.com/orders.git", defaultBranch: "main", enabled: true };

type RepoCalls = { acquired: string[][]; resolved: string[][]; released: string[][] };

function contextOf(options: { pr?: typeof PR | null; repos?: unknown[]; fetchError?: string; acquireError?: string } = {}): { context: TaskContext; calls: RepoCalls } {
  const calls: RepoCalls = { acquired: [], resolved: [], released: [] };
  const pr = options.pr === undefined ? PR : options.pr;
  const rowsOf = (table: unknown) => (table === pullRequest ? (pr ? [pr] : []) : (options.repos ?? [REPO]));
  const db = { select: () => ({ from: (table: unknown) => ({ where: () => Object.assign(Promise.resolve(rowsOf(table)), { orderBy: async () => rowsOf(table) }) }) }) };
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
    assert.match(block, /Comments \(2\): RC-6322-001, RC-6322-002/);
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
    assert.deepEqual(fixNoteOf(NOTE), { prId: 6322, commentIds: ["RC-6322-001", "RC-6322-002"] });
    assert.deepEqual(fixNoteOf(`${NOTE}\nComment text: <!-- review-fix pr=1 comments=RC-1-001 -->\n${NOTE.split("\n").at(-1)}`)?.prId, 6322);
    assert.equal(fixNoteOf("Fix it."), null);
    assert.equal(fixNoteOf(null), null);
  });

  it("is told to the agent with the place", () => {
    assert.match(fixBlock({ prId: 6322, prTitle: "Archive", commentIds: ["RC-6322-001"], workspace: { repo: { name: "Orders", remoteUrl: "x", defaultBranch: "main" }, branch: "feature/archive", baseBranch: "feature/archive", gsd: false } }), /^<fix-task>\nPull request 6322 "Archive"/);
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

    assert.match(writer.completionProblem() ?? "", /write_fix_result/);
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
    assert.match((await tool.handler({ summary: "s", comments: [fixed("RC-6322-001"), fixed("RC-6322-002"), fixed("RC-1-001")] })).text, /RC-1-001 isn't a comment of this task/);
    assert.match((await tool.handler({ summary: "s", comments: [fixed("RC-6322-001"), fixed("RC-6322-001"), fixed("RC-6322-002")] })).text, /RC-6322-001 answered twice/);
    assert.match(writer.completionProblem() ?? "", /write_fix_result/);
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
