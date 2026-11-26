import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { branchTip, handOverCommitMessage, squashBranch } from "./squashBranch";

const BRANCH = "feature/41239-limit";
const MESSAGE = "#41239 Add the Coverage Discovery transaction limit";

describe("squashBranch", () => {
  it("folds the commits the run made into one hand-over commit with the tip's tree and author", async () => {
    const work = workBranch();
    const since = head(work);

    commitFile(work, "a.txt", "one", "feat(01-01): store the limit");
    commitFile(work, "b.txt", "two", "test(01-02): add failing tests");
    commitFile(work, "a.txt", "three", "fix(01-01): refuse an unreadable limit");

    const tree = git(["rev-parse", "HEAD^{tree}"], work);
    const outcome = await squashBranch(work, { branch: BRANCH, since, message: MESSAGE });

    assert.equal(outcome.kind, "squashed");
    assert.equal(outcome.kind === "squashed" && outcome.folded, 3);
    assert.deepEqual(log(work, "origin/main..HEAD"), [MESSAGE]);
    assert.equal(git(["rev-parse", "HEAD^"], work), since);
    assert.equal(git(["rev-parse", "HEAD^{tree}"], work), tree);
    assert.equal(git(["log", "-1", "--format=%an <%ae>"], work), "Agent <agent@example.com>");
    assert.equal(git(["status", "--porcelain"], work), "");
    assert.equal(readFileSync(join(work, "a.txt"), "utf8"), "three\n");
  });

  it("changes nothing when the run made no commit, and never rewords commits made before it", async () => {
    const work = workBranch();

    commitFile(work, "a.txt", "one", "#41239 Fix review comments RC-1");

    const since = head(work);

    assert.deepEqual(await squashBranch(work, { branch: BRANCH, since, message: "#41239 Fix review comments RC-2" }), { kind: "nothing" });
    assert.equal(head(work), since);
  });

  it("keeps a person's unpushed local commit, with its message and author, under the run's one commit", async () => {
    const work = workBranch();

    git(["-c", "user.name=Person", "-c", "user.email=person@example.com", "commit", "--quiet", "--allow-empty", "-m", "Person: my local tweak"], work);

    const since = head(work);

    commitFile(work, "a.txt", "one", "feat: one");
    commitFile(work, "b.txt", "two", "feat: two");
    await squashBranch(work, { branch: BRANCH, since, message: MESSAGE });

    assert.deepEqual(log(work, "origin/main..HEAD"), [MESSAGE, "Person: my local tweak"]);
    assert.equal(git(["log", "-1", "--format=%an", "HEAD^"], work), "Person");
  });

  it("gives each run its own commit: a second fix run does not fold the first one's", async () => {
    const work = workBranch();

    commitFile(work, "a.txt", "one", "#41239 Fix review comments RC-1");

    const since = head(work);

    commitFile(work, "b.txt", "two", "fix: RC-2");
    commitFile(work, "c.txt", "three", "fix: RC-3");
    await squashBranch(work, { branch: BRANCH, since, message: "#41239 Fix review comments RC-2, RC-3" });

    assert.deepEqual(log(work, "origin/main..HEAD"), ["#41239 Fix review comments RC-2, RC-3", "#41239 Fix review comments RC-1"]);
  });

  it("keeps a branch whose run made exactly the hand-over commit", async () => {
    const work = workBranch();
    const since = head(work);

    commitFile(work, "a.txt", "one", MESSAGE);

    assert.deepEqual(await squashBranch(work, { branch: BRANCH, since, message: MESSAGE }), { kind: "kept", sha: head(work) });
  });

  it("never rewrites what a person pushed: only the run's commits after origin/<branch> are folded", async () => {
    const work = workBranch();
    const since = head(work);

    commitFile(work, "a.txt", "one", "feat: one");
    git(["push", "--quiet", "origin", `HEAD:refs/heads/${BRANCH}`], work);
    git(["fetch", "--quiet", "origin"], work);

    const pushed = head(work);

    commitFile(work, "a.txt", "two", "feat: two");
    commitFile(work, "b.txt", "two", "feat: three");
    await squashBranch(work, { branch: BRANCH, since, message: MESSAGE });

    assert.deepEqual(log(work, "origin/main..HEAD"), [MESSAGE, "feat: one"]);
    assert.equal(git(["rev-parse", "HEAD^"], work), pushed);
  });

  it("folds only the run's commits when origin/<branch> has diverged from the local branch", async () => {
    const work = workBranch();

    commitFile(work, "p.txt", "pushed", "pushed work");
    git(["push", "--quiet", "origin", `HEAD:refs/heads/${BRANCH}`], work);
    git(["fetch", "--quiet", "origin"], work);
    git(["reset", "--quiet", "--hard", "origin/main"], work);

    const since = head(work);

    commitFile(work, "a.txt", "one", "feat: one");
    commitFile(work, "b.txt", "two", "feat: two");
    await squashBranch(work, { branch: BRANCH, since, message: MESSAGE });

    assert.deepEqual(log(work, "origin/main..HEAD"), [MESSAGE]);
    assert.equal(git(["rev-parse", "HEAD^"], work), since);
  });

  it("leaves a branch alone that no longer descends from the run's start, or is not a local branch", async () => {
    const work = workBranch();

    commitFile(work, "a.txt", "one", "feat: one");

    const since = head(work);

    git(["reset", "--quiet", "--hard", "origin/main"], work);
    commitFile(work, "b.txt", "two", "feat: two");

    assert.equal((await squashBranch(work, { branch: BRANCH, since, message: MESSAGE })).kind, "skipped");
    assert.equal((await squashBranch(work, { branch: "feature/missing", since, message: MESSAGE })).kind, "skipped");
    assert.deepEqual(log(work, "origin/main..HEAD"), ["feat: two"]);
  });
});

describe("branchTip", () => {
  it("is the local branch's commit, or null for a branch that is not there", async () => {
    const work = workBranch();

    assert.equal(await branchTip(work, BRANCH), head(work));
    assert.equal(await branchTip(work, "feature/missing"), null);
  });
});

describe("handOverCommitMessage", () => {
  it("is the id and a one-line summary of at most 100 characters, without an id the summary already starts with", () => {
    assert.equal(handOverCommitMessage(41239, "Add the limit\nto the plan "), "#41239 Add the limit to the plan");
    assert.equal(handOverCommitMessage(41239, "#41239 Add the limit"), "#41239 Add the limit");
    assert.equal(handOverCommitMessage(41239, "PBI 41239: Add the limit (hot-fix)"), "#41239 Add the limit (hot-fix)");
    assert.equal(handOverCommitMessage(7, "x".repeat(150)), `#7 ${"x".repeat(100)}`);
  });
});

// A clone of a remote with one commit on main, and the work branch checked out from it.
function workBranch(): string {
  const root = mkdtempSync(join(tmpdir(), "squash-branch-"));
  const remote = join(root, "remote.git");
  const work = join(root, "work");

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, work]);
  git(["config", "user.name", "Agent"], work);
  git(["config", "user.email", "agent@example.com"], work);
  git(["config", "core.autocrlf", "false"], work);
  commitFile(work, "base.txt", "base", "base");
  git(["push", "--quiet", "origin", "HEAD:main"], work);
  git(["fetch", "--quiet", "origin"], work);
  git(["checkout", "--quiet", "-b", BRANCH], work);

  return work;
}

function commitFile(work: string, file: string, text: string, message: string): void {
  writeFileSync(join(work, file), `${text}\n`);
  git(["add", file], work);
  git(["commit", "--quiet", "-m", message], work);
}

function head(work: string): string {
  return git(["rev-parse", "HEAD"], work);
}

function log(work: string, range: string): string[] {
  return git(["log", "--format=%s", range], work).split("\n").filter(Boolean);
}

function git(args: string[], cwd?: string): string {
  return execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();
}
