import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { CommandRequest, CommandResult, SandboxAnswer } from "@powerloom/sandbox";
import { sandboxRunCommitFiles } from "../sandbox/sandboxRunCommitFiles";
import type { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import { runCommitFilesFor } from "./runCommitFilesFor";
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

  return { worktree, runRepo };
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
    const files = sandboxRunCommitFiles(bashSandbox(requests), { path: scene.worktree, runRepo: scene.runRepo });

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

describe("sandboxRunCommitFiles", () => {
  it("fails with git's own words when the log fails in the sandbox", async () => {
    const scene = runWithItsOwnGitDir();
    const files = sandboxRunCommitFiles(bashSandbox([]), { path: scene.worktree, runRepo: scene.runRepo });

    await assert.rejects(files("0".repeat(40)), /git log of the run's commits failed in the sandbox \(exit code 128\)/);
  });
});

describe("runCommitFilesFor", () => {
  it("reads through the sandbox only the worktree the run commits in with a git dir of its own", async () => {
    const requests: CommandRequest[] = [];
    const runSandbox = bashSandbox(requests) as RunSandboxHandle;
    const own = { repo: "demo", path: "/w/demo", runRepo: "/runs/demo/run-1", objectsDir: "/cache/demo/.git/objects" };

    const files = runCommitFilesFor({ runSandbox, runWorktree: { current: own } }, "/w/demo");

    assert.notEqual(files, null);
    assert.equal(runCommitFilesFor({ runSandbox, runWorktree: { current: { repo: "demo", path: "/w/demo" } } }, "/w/demo"), null);
    assert.equal(runCommitFilesFor({ runSandbox, runWorktree: { current: own } }, "/w/other"), null);
    assert.equal(runCommitFilesFor({ runWorktree: { current: own } }, "/w/demo"), null);
  });
});
