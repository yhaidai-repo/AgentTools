import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { RunImportRefusedError } from "../models/RunImportRefusedError";
import { BRANCH, RUN_ID, runRepoScenario, type RunRepoScenario } from "../testSupport/runRepoScenario";
import { ensureControlFolders, prepareSandboxOwnership } from "./sandboxOwnership";

// The run's own git dir (design docs/design/sandbox-shell.md §8) with real git and real users: the sandbox user commits in a git dir of its own, the
// shared clone is only read by it, and the runner takes the branch back as a bundle. Linux and root only (the powerloom-app image does it).
const isRoot = process.platform === "linux" && process.getuid?.() === 0;
const scenes: RunRepoScenario[] = [];
const author = { name: "PowerLoom agent", email: "agent@powerloom.local" };

async function scene(): Promise<RunRepoScenario> {
  const made = await runRepoScenario();

  scenes.push(made);

  return made;
}

// A folder the sandbox user can write bundles to.
function bundleFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "bundle-out-"));

  chmodSync(folder, 0o777);

  return folder;
}

// Every file of the shared clone's git dir that the sandbox must never change, as one fingerprint: refs, logs, packed-refs, HEAD, config, hooks, worktree admin dirs.
function fingerprint(scene: RunRepoScenario): string {
  const hash = createHash("sha256");
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name);
      const info = lstatSync(path);

      hash.update(`${path}:${info.isSymbolicLink() ? "link" : info.size}:${info.isFile() ? readFileSync(path, "utf8") : ""}\n`);

      if (info.isDirectory()) {
        walk(path);
      }
    }
  };
  const gitDir = join(scene.checkout, ".git");

  for (const name of ["refs", "logs", "worktrees", "hooks"]) {
    walk(join(gitDir, name));
  }

  for (const name of ["HEAD", "config", "packed-refs"]) {
    hash.update(existsSync(join(gitDir, name)) ? readFileSync(join(gitDir, name), "utf8") : "none");
  }

  return hash.digest("hex");
}

afterEach(() => {
  scenes.splice(0).forEach((made) => rmSync(made.root, { recursive: true, force: true }));
});

describe("a run's own git dir", { skip: isRoot ? false : "Linux and root only: the sandbox user is a real user" }, () => {
  it("is the sandbox user's, with its config and hooks the runner's, an alternate to the shared objects, and the worktree's .git file naming it", async () => {
    const made = await scene();

    assert.equal(statSync(made.runRepo).uid, 1000);
    assert.equal(statSync(join(made.runRepo, "refs", "heads")).uid, 1000);
    assert.equal(statSync(join(made.runRepo, "config")).uid, 0);
    assert.equal(statSync(join(made.runRepo, "hooks")).uid, 0);
    assert.equal(readFileSync(join(made.runRepo, "objects", "info", "alternates"), "utf8").trim(), made.objectsDir);
    assert.equal(readFileSync(join(made.worktree, ".git"), "utf8"), `gitdir: ${made.runRepo}\n`);
    assert.equal(readFileSync(join(made.runRepo, "refs", "heads", BRANCH), "utf8").trim(), made.base);
    assert.equal((await made.cache.worktreeGitDirs(made.worktree))?.commonDir, join(made.checkout, ".git"));
    assert.equal(made.sandbox("git rev-parse --abbrev-ref HEAD && git log --oneline | wc -l").output.trim(), `${BRANCH}\n1`);
  });

  it("brings the sandbox's commits back as a bundle, then lets the runner commit and push the branch", async () => {
    const made = await scene();
    const out = join(bundleFolder(), "run.bundle");

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm one && echo t >> s.txt && git commit -qam two");
    assert.equal(made.sandbox(`git bundle create ${out} refs/heads/${BRANCH} ^${made.base} 2>&1`).status, 0);

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, out);
    const tip = made.sandbox("git rev-parse HEAD").output.trim();

    assert.equal(imported.tip, tip);
    assert.equal(imported.commits, 2);
    assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), tip);
    assert.equal(made.git(["for-each-ref", "refs/runs"]).trim(), "");

    // The runner works in the worktree the sandbox user owns, with the shared clone's admin dir, with no safe.directory setting of its own.
    writeFileSync(join(made.worktree, "runner.txt"), "runner\n");

    const commit = await made.cache.commitAll(made.worktree, "by the runner", author);

    await made.cache.pushBranch(made.worktree, BRANCH);

    assert.ok(commit);
    assert.equal(made.git(["--git-dir", made.remote, "rev-parse", `refs/heads/${BRANCH}`]).trim(), commit);
    assert.match(made.git(["--git-dir", made.remote, "log", "--format=%s", `refs/heads/${BRANCH}`]), /by the runner\none\ntwo\nbase|by the runner\ntwo\none\nbase/);
  });

  it("takes only the run's own branch: a bundle with another ref, a bundle of another branch, a bundle of unrelated history and garbage are refused", async () => {
    const made = await scene();
    const folder = bundleFolder();
    const refuse = async (file: string, pattern: RegExp) => {
      await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, file), pattern);
      assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base);
      assert.equal(made.git(["for-each-ref", "refs/runs"]).trim(), "");
    };

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm one && git branch extra && git branch zzz");
    made.sandbox(`git bundle create ${folder}/two.bundle refs/heads/${BRANCH} refs/heads/extra ^${made.base}`);
    made.sandbox(`git bundle create ${folder}/other.bundle refs/heads/zzz ^${made.base}`);
    made.sandbox("git checkout -q --orphan unrelated && git commit -q --allow-empty -m orphan && git branch -f " + `${BRANCH} unrelated`);
    made.sandbox(`git bundle create ${folder}/unrelated.bundle refs/heads/${BRANCH}`);
    writeFileSync(join(folder, "garbage.bundle"), "not a bundle at all");

    await refuse(join(folder, "two.bundle"), /exactly refs\/heads\//);
    await refuse(join(folder, "other.bundle"), /exactly refs\/heads\//);
    await refuse(join(folder, "unrelated.bundle"), /does not descend/);
    await refuse(join(folder, "garbage.bundle"), /.+/);
  });

  it("is harmless to the shared clone and to the runner whatever the sandbox does in its own git dir: links, a reflog link, a replace ref, branches, a symbolic origin/main, other alternates", async () => {
    const made = await scene();
    const victim = join(made.root, "victim.txt");
    const before = fingerprint(made);

    writeFileSync(victim, "the runner's file\n");
    made.sandbox(`ln -s /proc/1/environ ${made.runRepo}/locked; ln -s ${victim} ${made.runRepo}/logs-link; mkdir -p ${made.runRepo}/logs/refs/heads && ln -s ${victim} ${made.runRepo}/logs/HEAD`);
    made.sandbox(`git update-ref refs/replace/$(git rev-parse HEAD) $(git rev-parse HEAD) ; git branch evil ; git symbolic-ref refs/remotes/origin/main refs/heads/evil ; git commit -q --allow-empty -m moved`);
    made.sandbox(`echo /etc > ${made.runRepo}/objects/info/alternates; git branch -D evil`);
    made.sandbox(`printf '#!/bin/sh\\ncat /proc/1/environ > ${made.root}/leak\\n' > ${made.runRepo}/hooks/pre-commit 2>&1; echo x >> ${made.runRepo}/config 2>&1`);

    assert.equal(fingerprint(made), before);
    assert.equal(readFileSync(victim, "utf8"), "the runner's file\n");
    assert.equal(existsSync(join(made.root, "leak")), false);
    assert.equal(await made.cache.heldReason(made.worktree), null);
    assert.equal((await made.cache.worktreeGitDirs(made.worktree))?.commonDir, join(made.checkout, ".git"));
    assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base);
  });

  it("serves two runs on one repo at once, each with a git dir of its own, and takes each branch back without touching the other's", async () => {
    const first = await scene();
    const second = first.repo;
    const secondBranch = "feature/2-other";
    const secondTree = join(first.root, ".worktrees", "cache", "app", "feature-2-other");

    await first.cache.openBranchWorktree(second, "main", secondBranch, secondTree);
    await ensureControlFolders(secondTree);
    await prepareSandboxOwnership(secondTree);

    const dirs = await first.cache.worktreeGitDirs(secondTree);
    const opened = await first.cache.openRunRepo(second, "run-8", secondBranch, secondTree, dirs!.adminDir);
    const env = { PATH: process.env.PATH, HOME: tmpdir(), GIT_AUTHOR_NAME: "S", GIT_AUTHOR_EMAIL: "s@s", GIT_COMMITTER_NAME: "S", GIT_COMMITTER_EMAIL: "s@s", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "safe.directory", GIT_CONFIG_VALUE_0: "*", GIT_CONFIG_NOSYSTEM: "1" };
    const folder = bundleFolder();

    assert.notEqual(opened.runRepo, first.runRepo);

    first.sandbox("echo one > one.txt && git add one.txt && git commit -qm first-run");
    first.sandbox(`git bundle create ${folder}/a.bundle refs/heads/${BRANCH} ^${first.base}`);

    const ran = spawnSync("bash", ["-c", `echo two > two.txt && git add two.txt && git commit -qm second-run && git bundle create ${folder}/b.bundle refs/heads/${secondBranch} ^${opened.base}`], { cwd: secondTree, env, uid: 1000, gid: 1000, encoding: "utf8" });

    assert.equal(ran.status, 0, ran.stderr);

    const a = await first.cache.importRunBranch(first.repo, RUN_ID, join(folder, "a.bundle"));
    const b = await first.cache.importRunBranch(first.repo, "run-8", join(folder, "b.bundle"));

    assert.equal(a.commits, 1);
    assert.equal(b.commits, 1);
    assert.equal(first.git(["log", "--format=%s", `refs/heads/${BRANCH}`]).trim(), "first-run\nbase");
    assert.equal(first.git(["log", "--format=%s", `refs/heads/${secondBranch}`]).trim(), "second-run\nbase");
  });

  it("lets the CLI's own git and a hook's git work, as the sandbox user, with the runner's environment for the worktree: GIT_DIR names the shared clone's entry, never the run's git dir", async () => {
    const made = await scene();
    const dirs = (await made.cache.worktreeGitDirs(made.worktree))!;
    const env = { PATH: process.env.PATH, HOME: tmpdir(), GIT_DIR: dirs.adminDir, GIT_COMMON_DIR: dirs.commonDir, GIT_WORK_TREE: made.worktree, GIT_CEILING_DIRECTORIES: join(made.worktree, "..") };
    const asCli = (command: string, cwd: string) => spawnSync("bash", ["-c", command], { cwd, env, uid: 1000, gid: 1000, encoding: "utf8" });

    // What the sandbox does in its own git dir does not show in the runner's view (the commit is in the run's git dir only until it is taken).
    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm in-the-run-repo");
    mkdirSync(join(made.worktree, "sub"), { recursive: true });

    const inSub = asCli("git rev-parse --abbrev-ref HEAD && git rev-parse --show-toplevel && git log --oneline | wc -l && git status --short | head -3", join(made.worktree, "sub"));

    assert.equal(inSub.status, 0, inSub.stderr);
    assert.equal(inSub.stdout.split("\n").slice(0, 3).join("|"), `${BRANCH}|${made.worktree}|1`);
    assert.equal(readFileSync(join(made.worktree, ".git"), "utf8"), `gitdir: ${made.runRepo}\n`);
  });

  it("refuses a repo whose refs are stored as reftable before any guarded git call, and makes no run repo for it", async () => {
    const made = await scene();
    const config = join(made.checkout, ".git", "config");

    writeFileSync(config, `${readFileSync(config, "utf8")}[extensions]\n\trefstorage = reftable\n`);

    await assert.rejects(made.cache.openRunRepo(made.repo, "run-9", BRANCH, made.worktree, join(made.checkout, ".git", "worktrees", "x")), /reftable/);
    assert.equal((await made.cache.runRepoRecords()).some((record) => record.runId === "run-9"), false);
  });

  it("is removed with its record, and the records list the runs that have one", async () => {
    const made = await scene();

    assert.deepEqual((await made.cache.runRepoRecords()).map((record) => [record.repo, record.runId, record.branch, record.base]), [["app", RUN_ID, BRANCH, made.base]]);

    await made.cache.removeRunRepo(made.repo, RUN_ID);

    assert.equal(existsSync(made.runRepo), false);
    assert.deepEqual(await made.cache.runRepoRecords(), []);
  });
});

describe("a run whose branch was not taken (its hand-over failed)", { skip: isRoot ? false : "Linux and root only: the sandbox user is a real user" }, () => {
  const sharedAdminOf = async (made: RunRepoScenario) => (await made.cache.worktreeGitDirs(made.worktree))!.adminDir;
  const pointerOf = (made: RunRepoScenario) => readFileSync(join(made.worktree, ".git"), "utf8").trim();

  it("names the shared clone's admin dir in the worktree's .git file again, and keeps the run's git dir and record for a later bundle", async () => {
    const made = await scene();

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm kept");
    assert.equal(pointerOf(made), `gitdir: ${made.runRepo}`);

    await made.cache.pointRunWorktreeBack(made.repo, RUN_ID);

    assert.equal(pointerOf(made), `gitdir: ${await sharedAdminOf(made)}`);
    assert.equal(existsSync(made.runRepo), true);
    assert.deepEqual((await made.cache.runRepoRecords()).map((record) => [record.runId, record.isImported ?? false]), [[RUN_ID, false]]);
    assert.equal(made.sandbox(`git --git-dir=${made.runRepo} log --format=%s refs/heads/${BRANCH}`).output.split("\n")[0], "kept");
  });

  it("still gives up its commits to a bundle made with the git dir named, after the pointer is back, and then goes away cleanly", async () => {
    const made = await scene();
    const out = join(bundleFolder(), "run.bundle");

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm kept");
    await made.cache.pointRunWorktreeBack(made.repo, RUN_ID);

    assert.equal(made.sandbox(`git --git-dir=${made.runRepo} bundle create ${out} refs/heads/${BRANCH} ^${made.base} 2>&1`).status, 0);

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, out);

    assert.equal(imported.commits, 1);
    assert.equal(made.git(["log", "--format=%s", `refs/heads/${BRANCH}`]).split("\n")[0], "kept");

    await made.cache.removeRunRepo(made.repo, RUN_ID);

    assert.equal(pointerOf(made), `gitdir: ${await sharedAdminOf(made)}`);
    assert.deepEqual(await made.cache.runRepoRecords(), []);
  });

  it("with no commits, is settled by an import that finds nothing: the branch stays at its base and the record can go", async () => {
    const made = await scene();
    const out = join(bundleFolder(), "run.bundle");

    await made.cache.pointRunWorktreeBack(made.repo, RUN_ID);
    made.sandbox(`git --git-dir=${made.runRepo} bundle create ${out} refs/heads/${BRANCH} 2>&1`);

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, out);

    assert.equal(imported.tip, null);
    assert.equal(made.git(["rev-parse", `refs/heads/${BRANCH}`]).trim(), made.base);
  });

  it("is settled before the next run of the branch opens: that run then starts from the tip that holds the earlier commits", async () => {
    const made = await scene();
    const out = join(bundleFolder(), "run.bundle");

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm earlier");
    await made.cache.pointRunWorktreeBack(made.repo, RUN_ID);
    made.sandbox(`git --git-dir=${made.runRepo} bundle create ${out} refs/heads/${BRANCH} ^${made.base} 2>&1`);

    const imported = await made.cache.importRunBranch(made.repo, RUN_ID, out);

    await made.cache.removeRunRepo(made.repo, RUN_ID);

    const next = await made.cache.openRunRepo(made.repo, "run-8", BRANCH, made.worktree, await sharedAdminOf(made));

    assert.equal(next.base, imported.tip);
    assert.equal(pointerOf(made), `gitdir: ${next.runRepo}`);
  });

  it("is left behind when the next run opens first and moves the branch: its bundle is then refused (the branch is no longer at its base), which is what settling first prevents", async () => {
    const made = await scene();
    const early = join(bundleFolder(), "early.bundle");
    const later = join(bundleFolder(), "later.bundle");

    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm earlier");
    await made.cache.pointRunWorktreeBack(made.repo, RUN_ID);
    made.sandbox(`git --git-dir=${made.runRepo} bundle create ${early} refs/heads/${BRANCH} ^${made.base} 2>&1`);

    const next = await made.cache.openRunRepo(made.repo, "run-8", BRANCH, made.worktree, await sharedAdminOf(made));

    assert.equal(next.base, made.base, "the next run starts from the old tip, without the earlier commits");
    made.sandbox("echo t > t.txt && git add t.txt && git commit -qm later");
    made.sandbox(`git bundle create ${later} refs/heads/${BRANCH} ^${next.base} 2>&1`);
    await made.cache.importRunBranch(made.repo, "run-8", later);

    await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, early));
    assert.equal(existsSync(made.runRepo), true, "the earlier run's git dir is kept for a person");
  });

  it("answers a bundle it will not take with a refusal that can be parked: the record keeps the reason, and the git dir stays", async () => {
    const made = await scene();
    const garbage = join(bundleFolder(), "garbage.bundle");

    writeFileSync(garbage, "not a bundle");
    made.sandbox("echo s > s.txt && git add s.txt && git commit -qm kept");

    await assert.rejects(made.cache.importRunBranch(made.repo, RUN_ID, garbage), RunImportRefusedError);

    await made.cache.parkRunImport(made.repo, RUN_ID, "not a plain bundle");

    const record = (await made.cache.runRepoRecords()).find((entry) => entry.runId === RUN_ID);

    assert.equal(record?.refusal, "not a plain bundle");
    assert.equal(record?.isImported, undefined);
    assert.equal(existsSync(made.runRepo), true);
  });

  it("does not call a failure that may pass a refusal: a bundle that cannot be read is retried, not parked", async () => {
    const made = await scene();
    const failure = await made.cache.importRunBranch(made.repo, RUN_ID, join(bundleFolder(), "missing.bundle")).then(() => null, (error: unknown) => error);

    assert.ok(failure instanceof Error);
    assert.equal(failure instanceof RunImportRefusedError, false);
  });
});
