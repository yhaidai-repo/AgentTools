import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { pullRequest } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { BetterReviewWriter } from "../betterReview/BetterReviewWriter";
import { readBranchHeads } from "../betterReview/readBranchHeads";
import { fakeDb } from "../devHubSources/fakeDb";
import { localChangesAmong } from "../devHubSources/localChanges";
import { planSources } from "../devHubSources/sourcesPlan";
import type { AgentDeps } from "../models/AgentDeps";
import type { TaskContext } from "../models/TaskContext";
import { pinRunnerBranch } from "../review/pinRunnerBranch";
import { readBranchSource } from "./branchSource";
import type { BranchReaderOf } from "./models/BranchReaderOf";
import { pcFixture, type PcFixture } from "./pcCheckoutFixture";
import { READ_PC_CHECKOUTS_INTEGRATION } from "./readPcCheckoutsGrant";

type PullRequestRow = typeof pullRequest.$inferSelect;

const PR = { id: 9000004, origin: "runner", sourceRef: "refs/heads/feature/7", sourceCommit: "a".repeat(40) } as PullRequestRow;
const CONTEXT = { vault: "work", agentId: "autotest", runId: 7, owner: "powerloom-run-7", taskId: null, pbiId: null };

function readerOf(fixture: PcFixture, pcCheckout: string | null): BranchReaderOf {
  return (branch) => (runner) => readBranchSource(fixture.deps, { repo: fixture.repo, branch, pcCheckout, owner: "run:1" }, runner);
}

const ACCESS = { client: {} as never, url: "http://devhub", buildUnpushedBranches: true };

function depsOf(fixture: PcFixture): AgentDeps {
  return { ...fixture.deps, db: fakeDb([]) } as unknown as AgentDeps;
}

// The database answers, in order: the task (naming the person's checkout and the repo), and the vault's enabled repos.
function planDeps(fixture: PcFixture): AgentDeps {
  const task = [{ data: { pcCheckout: fixture.person, repos: ["app"] } }];
  const repos = [{ id: "app-id", name: "app", remoteUrl: fixture.repo.remoteUrl, defaultBranch: "main", excluded: false }];

  return { ...fixture.deps, db: fakeDb([task, task, repos]) } as unknown as AgentDeps;
}

// PowerLoom's branch, and the person's checkout of it with one commit more.
async function pcAhead(): Promise<PcFixture> {
  const fixture = await pcFixture();

  await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });
  fixture.git(["fetch", "--quiet", join(fixture.cache.root, "app"), "feature/7:feature/7"], fixture.person);
  fixture.git(["checkout", "--quiet", "feature/7"], fixture.person);
  fixture.commit(fixture.person, { "pc.txt": "pc\n" });

  return fixture;
}

function writerWith(granted: boolean): BetterReviewWriter {
  const agent = structuredClone(AGENT_DEFAULTS.find((entry) => entry.id === "better-review")!);

  agent.capabilities.integrations = { ...agent.capabilities.integrations, [READ_PC_CHECKOUTS_INTEGRATION]: granted };

  return new BetterReviewWriter({ agent, deps: { db: fakeDb([]) } } as unknown as TaskContext);
}

describe("Better Review picks each source", () => {
  it("reviews PowerLoom's commit as before while the grant is off", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.write(runner.path, { "r.txt": "uncommitted\n" });

    const pinned = await pinRunnerBranch(fixture.cache, fixture.repo, PR, null);

    assert.equal(pinned.pr.sourceCommit, runner.head);
    assert.match(pinned.note ?? "", /local, not pushed/);
  });

  it("reviews the uncommitted edits of PowerLoom's worktree as a snapshot with the grant on", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.write(runner.path, { "r.txt": "uncommitted\n" });

    const pinned = await pinRunnerBranch(fixture.cache, fixture.repo, PR, readerOf(fixture, null));

    assert.notEqual(pinned.pr.sourceCommit, runner.head);
    assert.equal(fixture.git(["rev-parse", `${pinned.pr.sourceCommit}^`], join(fixture.cache.root, "app")), runner.head);
    assert.match(pinned.note ?? "", /local, not pushed.*\n.*uncommitted edits of PowerLoom's worktree of feature\/7/s);
  });

  it("reviews the PC checkout the task names when PowerLoom has no copy of the branch", async () => {
    const fixture = await pcFixture();

    fixture.git(["checkout", "--quiet", "-b", "feature/7"], fixture.person);

    const head = fixture.commit(fixture.person, { "pc.txt": "pc\n" });
    const pinned = await pinRunnerBranch(fixture.cache, fixture.repo, PR, readerOf(fixture, fixture.person));
    const place = { vault: "work", pbiId: 7, repo: fixture.repo, branch: "feature/7", base: "main" };
    const heads = await readBranchHeads(fixture.cache, place, readerOf(fixture, fixture.person)("feature/7"));

    assert.equal(pinned.pr.sourceCommit, head);
    assert.match(pinned.note ?? "", /read from the PC checkout/);
    assert.equal(heads.heads?.branch.commit, head);
  });

  it("can't start while a task names a PC checkout and the grant is off; starts the check with it on", async () => {
    const task = { id: "XT-011", vault: "work", pbiId: 7, data: { prId: 12, pcCheckout: "D:\\Projects\\App" } } as never;

    assert.match((await writerWith(false).inputProblem(task)) ?? "", /The review can't start: this task names a checkout on this PC .*tick 'Read PC checkouts'/);
    assert.equal(await writerWith(true).inputProblem(task), null);
  });
});

describe("Autotest picks each source", () => {
  it("sends PowerLoom's branch when it is not pushed", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    const changes = await localChangesAmong(depsOf(fixture), CONTEXT, [fixture.repo], "feature/7", null);

    assert.deepEqual(changes.branches.map((entry) => [entry.branch, entry.sha, entry.base]), [["feature/7", runner.head, "main"]]);
  });

  it("sends the snapshot of a pushed branch whose worktree has uncommitted edits, and nothing without edits", async () => {
    const fixture = await pcFixture();
    const runner = await fixture.runnerBranch("feature/7", { "r.txt": "runner\n" });

    fixture.git(["push", "--quiet", "origin", "feature/7"], runner.path);

    const clean = await localChangesAmong(depsOf(fixture), CONTEXT, [fixture.repo], "feature/7", null);

    fixture.write(runner.path, { "r.txt": "uncommitted\n" });

    const edited = await localChangesAmong(depsOf(fixture), CONTEXT, [fixture.repo], "feature/7", null);

    assert.deepEqual(clean.branches, []);
    assert.equal(edited.branches.length, 1);
    assert.notEqual(edited.branches[0].sha, runner.head);
    assert.match(edited.notes.join("\n"), /uncommitted edits of PowerLoom's worktree/);
  });

  it("names the winning PC checkout for DevHub to build as it is, sends nothing and makes no snapshot", async () => {
    const fixture = await pcAhead();
    const edited = "uncommitted on the PC\n";

    fixture.write(fixture.person, { "pc.txt": edited });

    const changes = await localChangesAmong(depsOf(fixture), CONTEXT, [fixture.repo], "feature/7", fixture.person);
    const editedBlob = fixture.git(["hash-object", "--stdin"], fixture.person, edited);

    assert.deepEqual(changes.branches, []);
    assert.deepEqual(changes.checkouts, [{ repo: "app", hostPath: fixture.person }]);
    assert.match(changes.notes.join("\n"), /DevHub builds feature\/7 of app from the PC checkout .* as it is, uncommitted edits included/);
    assert.throws(() => fixture.git(["cat-file", "-e", editedBlob], join(fixture.cache.root, "app")));
  });

  it("plans the PC checkout's build in start_stack's plan, and none when PowerLoom's copy wins", async () => {
    const pcWins = await pcAhead();
    const runnerWins = await pcFixture();
    const runner = await runnerWins.runnerBranch("feature/7", { "r.txt": "runner\n" });

    const pcPlan = await planSources(planDeps(pcWins), ACCESS, { ...CONTEXT, taskId: "TT-1" }, "feature/7", true);
    const runnerPlan = await planSources(planDeps(runnerWins), ACCESS, { ...CONTEXT, taskId: "TT-1" }, "feature/7", true);

    assert.deepEqual(pcPlan, { kind: "none", notes: [`DevHub builds feature/7 of app from the PC checkout ${pcWins.person} as it is, uncommitted edits included.`], checkouts: [{ repo: "app", hostPath: pcWins.person }] });
    assert.equal(runnerPlan.kind, "import");
    assert.deepEqual(runnerPlan.kind === "import" ? runnerPlan.branches.map((entry) => entry.sha) : [], [runner.head]);
    assert.equal("checkouts" in runnerPlan, false);
  });

  it("refuses start_stack while the task names a PC checkout and the grant is off", async () => {
    const deps = { db: fakeDb([[{ data: { pcCheckout: "D:\\Projects\\App" } }]]), repoCache: {} } as unknown as AgentDeps;
    const access = { client: {} as never, url: "http://devhub", buildUnpushedBranches: true };

    const plan = await planSources(deps, access, { ...CONTEXT, taskId: "TT-1" }, "feature/7", false);

    assert.equal(plan.kind, "refused");
    assert.match(plan.kind === "refused" ? plan.result.text : "", /names a checkout on this PC \(D:\\Projects\\App\).*'Read PC checkouts'.*Nothing was started\./s);
  });
});
