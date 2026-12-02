import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import type { CommandRequest, CommandResult, SandboxAnswer } from "@powerloom/sandbox";
import { sandboxRunGit } from "../sandbox/sandboxRunGit";
import type { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import { runGitFor } from "./runGitFor";
import { WorktreeBuildSource } from "./WorktreeBuildSource";

// A run whose sandbox mounts its worktree commits into a git dir of its own (RunRepos); the runner's git sees the shared clone's branch, still at the
// tip the run started at (KI-039, run 8128: a trivial build that committed csv.js was read as "0 of 1 plans are done"). Real git on both sides; only
// the sandbox service is replaced by bash on this machine.
const roots: string[] = [];
const noInspect = async () => ({});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString().trim();
}

interface RunScene {
  worktree: string;
  runRepo: string;
  base: string;
}

// origin/main and the shared branch at one commit; the run's commit that touches csv.js lives only in its own git dir.
function runWithItsOwnGitDir(): RunScene {
  const root = mkdtempSync(join(tmpdir(), "build-source-"));
  const origin = join(root, "origin");
  const worktree = join(root, "worktree");
  const runRepo = join(root, "run-repo");

  roots.push(root);
  mkdirSync(origin);
  git(origin, "init", "--quiet", "-b", "main");
  writeFileSync(join(origin, "csv.js"), "export const row = (values) => values.join(\",\");\n");
  git(origin, "add", ".");
  git(origin, "commit", "--quiet", "-m", "seed");
  git(root, "clone", "--quiet", origin, worktree);
  git(worktree, "checkout", "--quiet", "-b", "feature");

  const base = git(worktree, "rev-parse", "HEAD");

  git(root, "init", "--quiet", "--bare", runRepo);
  writeFileSync(join(runRepo, "objects", "info", "alternates"), `${join(worktree, ".git", "objects")}\n`);
  git(root, `--git-dir=${runRepo}`, "symbolic-ref", "HEAD", "refs/heads/feature");
  git(root, `--git-dir=${runRepo}`, "update-ref", "refs/heads/feature", base);
  git(root, `--git-dir=${runRepo}`, "read-tree", base);
  writeFileSync(join(worktree, "csv.js"), "export const row = (values) => values.map((value) => value.trim()).join(\",\");\n");
  git(worktree, `--git-dir=${runRepo}`, `--work-tree=${worktree}`, "commit", "--quiet", "-am", "trim cells");

  return { worktree, runRepo, base };
}

function commitInRunRepo(scene: RunScene, path: string, message: string): string {
  mkdirSync(dirname(join(scene.worktree, path)), { recursive: true });
  writeFileSync(join(scene.worktree, path), `${message}\n`);
  git(scene.worktree, `--git-dir=${scene.runRepo}`, `--work-tree=${scene.worktree}`, "add", path);
  git(scene.worktree, `--git-dir=${scene.runRepo}`, `--work-tree=${scene.worktree}`, "commit", "--quiet", "-m", message);

  return git(scene.worktree, `--git-dir=${scene.runRepo}`, "rev-parse", "HEAD");
}

function sourceWithRunGit(scene: RunScene, requests: CommandRequest[] = []): WorktreeBuildSource {
  const runGit = sandboxRunGit(bashSandbox(requests), { path: scene.worktree, runRepo: scene.runRepo });

  return new WorktreeBuildSource(scene.worktree, noInspect, runGit);
}

function bashSandbox(requests: CommandRequest[]): Pick<RunSandboxHandle, "run"> {
  return {
    run: async (request): Promise<SandboxAnswer<CommandResult>> => {
      const ran = spawnSync("bash", ["--noprofile", "--norc", "-c", `${request.command} 2>&1`], { cwd: request.cwd, encoding: "utf8" });

      requests.push(request);

      return { ok: true, value: { exitCode: ran.status, output: ran.stdout ?? "", truncated: false, timedOut: false, durationMs: 1, outputFile: "/workspace/.out/1.log" } };
    },
  };
}

after(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("WorktreeBuildSource.filesChanged", () => {
  it("lists the files of the run's own commits through its sandbox, since the base's commit the runner resolved", async () => {
    const scene = runWithItsOwnGitDir();
    const requests: CommandRequest[] = [];
    const files = sandboxRunGit(bashSandbox(requests), { path: scene.worktree, runRepo: scene.runRepo });

    const changed = await new WorktreeBuildSource(scene.worktree, noInspect, files).filesChanged("main");

    assert.deepEqual(changed, ["csv.js"]);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].plain, true);
    assert.match(requests[0].command, new RegExp(`${git(scene.worktree, "rev-parse", "origin/main")}\\.\\.HEAD`));
  });

  it("lists the branch's commits with the runner's git when the run has no git dir of its own", async () => {
    const scene = runWithItsOwnGitDir();

    writeFileSync(join(scene.worktree, "csv.test.js"), "// test\n");
    git(scene.worktree, "add", "csv.test.js");
    git(scene.worktree, "commit", "--quiet", "-m", "test");

    const changed = await new WorktreeBuildSource(scene.worktree, noInspect).filesChanged("main");

    assert.deepEqual(changed, ["csv.test.js"]);
  });
});

describe("WorktreeBuildSource.agentFilesAdded", () => {
  it("refuses agent working files the run committed in its own git dir, which the runner's git does not see", async () => {
    const scene = runWithItsOwnGitDir();

    commitInRunRepo(scene, ".planning/STATE.md", "plan state");

    assert.deepEqual(await new WorktreeBuildSource(scene.worktree, noInspect).agentFilesAdded("main"), []);
    assert.deepEqual(await sourceWithRunGit(scene).agentFilesAdded("main"), [".planning/STATE.md"]);
  });

  it("finds a file the run added in one commit and removed in the next", async () => {
    const scene = runWithItsOwnGitDir();

    commitInRunRepo(scene, ".claude/scratch.md", "scratch");
    git(scene.worktree, `--git-dir=${scene.runRepo}`, `--work-tree=${scene.worktree}`, "rm", "--quiet", ".claude/scratch.md");
    git(scene.worktree, `--git-dir=${scene.runRepo}`, `--work-tree=${scene.worktree}`, "commit", "--quiet", "-m", "drop scratch");

    assert.deepEqual(await sourceWithRunGit(scene).agentFilesAdded("main"), [".claude/scratch.md"]);
  });

  it("leaves a run's source files alone", async () => {
    const scene = runWithItsOwnGitDir();

    assert.deepEqual(await sourceWithRunGit(scene).agentFilesAdded("main"), []);
  });

  it("finds the branch's agent files with the runner's git when the run has no git dir of its own", async () => {
    const scene = runWithItsOwnGitDir();

    mkdirSync(join(scene.worktree, ".planning"));
    writeFileSync(join(scene.worktree, ".planning", "STATE.md"), "state\n");
    git(scene.worktree, "add", ".planning/STATE.md");
    git(scene.worktree, "commit", "--quiet", "-m", "state");

    assert.deepEqual(await new WorktreeBuildSource(scene.worktree, noInspect).agentFilesAdded("main"), [".planning/STATE.md"]);
  });
});

describe("WorktreeBuildSource.commits and head", () => {
  it("read the run's own git dir through its sandbox, where the runner's git still sees the start of the run", async () => {
    const scene = runWithItsOwnGitDir();
    const second = commitInRunRepo(scene, "csv.test.js", "add test");
    const runnerSource = new WorktreeBuildSource(scene.worktree, noInspect);
    const runSource = sourceWithRunGit(scene);
    const commits = await runSource.commits("main");

    assert.deepEqual(commits.map((commit) => commit.message), ["trim cells", "add test"]);
    assert.equal(commits[1].sha, second);
    assert.equal(await runSource.head(), second);
    assert.deepEqual(await runnerSource.commits("main"), []);
    assert.equal(await runnerSource.head(), scene.base);
  });

  it("read the branch with the runner's git when the run has no git dir of its own", async () => {
    const scene = runWithItsOwnGitDir();

    writeFileSync(join(scene.worktree, "csv.test.js"), "// test\n");
    git(scene.worktree, "add", "csv.test.js");
    git(scene.worktree, "commit", "--quiet", "-m", "test");

    const source = new WorktreeBuildSource(scene.worktree, noInspect);
    const commits = await source.commits("main");

    assert.deepEqual(commits.map((commit) => commit.message), ["test"]);
    assert.equal(commits[0].sha, git(scene.worktree, "rev-parse", "HEAD"));
    assert.equal(await source.head(), commits[0].sha);
  });
});

describe("sandboxRunGit", () => {
  it("fails with git's own words when the log fails in the sandbox", async () => {
    const scene = runWithItsOwnGitDir();
    const runGit = sandboxRunGit(bashSandbox([]), { path: scene.worktree, runRepo: scene.runRepo });

    await assert.rejects(runGit(["log", "--format=", `${"0".repeat(40)}..HEAD`]), /git log of the run's commits failed in the sandbox \(exit code 128\)/);
  });

  it("fails when the sandbox cut the answer off, since a gate must not pass on half a list", async () => {
    const scene = runWithItsOwnGitDir();
    const cutOff: Pick<RunSandboxHandle, "run"> = {
      run: async () => ({ ok: true, value: { exitCode: 0, output: "csv.js\n", truncated: true, timedOut: false, durationMs: 1, outputFile: "/workspace/.out/1.log" } }),
    };

    await assert.rejects(sandboxRunGit(cutOff, { path: scene.worktree, runRepo: scene.runRepo })(["log"]), /git log of the run's commits was cut off in the sandbox/);
  });
});

describe("runGitFor", () => {
  it("reads through the sandbox only the worktree the run commits in with a git dir of its own", async () => {
    const requests: CommandRequest[] = [];
    const runSandbox = bashSandbox(requests) as RunSandboxHandle;
    const own = { repo: "demo", path: "/w/demo", runRepo: "/runs/demo/run-1", objectsDir: "/cache/demo/.git/objects" };

    const files = runGitFor({ runSandbox, runWorktree: { current: own } }, "/w/demo");

    assert.notEqual(files, null);
    assert.equal(runGitFor({ runSandbox, runWorktree: { current: { repo: "demo", path: "/w/demo" } } }, "/w/demo"), null);
    assert.equal(runGitFor({ runSandbox, runWorktree: { current: own } }, "/w/other"), null);
    assert.equal(runGitFor({ runWorktree: { current: own } }, "/w/demo"), null);
  });
});
