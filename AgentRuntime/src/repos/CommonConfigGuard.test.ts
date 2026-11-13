import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import type { ConfigGuardFixture } from "../testSupport/models/ConfigGuardFixture";
import { ShellTestScratch } from "../testSupport/shellTestScratch";
import { CommonConfigGuard } from "./CommonConfigGuard";
import { lockControlFiles, lockRepoControlFiles } from "./controlFiles";
import { git } from "./git";
import { guardRepos } from "./repoGuards";
import { RepoGuardError } from "./RepoGuardError";

const PLANTED = [
  "core.fsmonitor /tmp/evil",
  "core.hooksPath /tmp/evil-hooks",
  "alias.st !/tmp/evil",
  "filter.evil.clean /tmp/evil",
  "include.path /tmp/evil.config",
  "remote.origin.uploadpack /tmp/evil",
  "merge.evil.driver /tmp/evil",
  "diff.evil.textconv /tmp/evil",
  "url.ext::sh.insteadOf https://dev.azure.com/",
];
const REMOTE = "https://dev.azure.com/org/app";
const scratches: ShellTestScratch[] = [];

function setup(): ConfigGuardFixture {
  const scratch = new ShellTestScratch();
  const { cache, worktree } = scratch.worktree();
  const restored: string[][] = [];
  const guard = new CommonConfigGuard(scratch.root, scratch.folder("snapshots"), (_gitDir, keys) => restored.push(keys));

  scratches.push(scratch);
  scratch.run(`git config remote.origin.url ${REMOTE}`, cache);

  return { scratch, cache, worktree, restored, guard, config: () => scratch.run("git config --file .git/config --list", cache).stdout };
}

// git hides the file on Windows, which keeps it from being written in place.
function rewriteDotGit(worktree: string, content: string): void {
  rmSync(`${worktree}/.git`, { force: true });
  writeFileSync(`${worktree}/.git`, content);
}

function plant(fixture: ConfigGuardFixture): void {
  fixture.scratch.run(PLANTED.map((line) => `git config ${line}`).join(" && "), fixture.cache);
}

afterEach(() => {
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("CommonConfigGuard git dirs", () => {
  it("finds the cache's own git dirs for a checkout and for a worktree, and leaves a folder of no cache alone", async () => {
    const { scratch, cache, worktree, guard } = setup();

    const checkout = await guard.locate(cache);
    const linked = await guard.locate(worktree);

    assert.match(checkout?.commonDir ?? "", /cache[\\/]\.git$/);
    assert.deepEqual(checkout?.env, {});
    assert.match(linked?.env.GIT_DIR ?? "", /cache[\\/]\.git[\\/]worktrees[\\/]worktree$/);
    assert.match(linked?.env.GIT_COMMON_DIR ?? "", /cache[\\/]\.git$/);
    assert.match(linked?.env.GIT_WORK_TREE ?? "", /worktree$/);
    assert.equal(await guard.locate(scratch.folder("elsewhere")), null);
  });

  it("does not follow a .git file an agent rewrote to its own git dir", async () => {
    const { worktree, guard } = setup();

    mkdirSync(`${worktree}/evil`);
    writeFileSync(`${worktree}/evil/commondir`, ".\n");
    rewriteDotGit(worktree, "gitdir: evil\n");

    assert.equal(await guard.locate(worktree), null);
  });

  it("calls a worktree whose admin dir git removed stale, which is not a refusal: the runner makes it again", async () => {
    const { scratch, cache, worktree, guard } = setup();

    scratch.run("git worktree remove --force ../worktree", cache);
    mkdirSync(worktree);
    writeFileSync(`${worktree}/.git`, `gitdir: ${cache}/.git/worktrees/worktree\n`);

    await assert.rejects(guard.locate(worktree), (error: Error) => /is stale/.test(error.message) && !(error instanceof RepoGuardError));
  });

  it("refuses a .git file that names another worktree's admin dir, which does not lead back", async () => {
    const { scratch, cache, worktree, guard } = setup();

    scratch.run("git worktree add -q ../other -b other", cache);
    rewriteDotGit(worktree, `gitdir: ${cache}/.git/worktrees/other\n`);

    await assert.rejects(guard.locate(worktree), (error: Error) => error instanceof RepoGuardError && /does not lead back/.test(error.message));
  });

  it("makes git() refuse a worktree whose .git file leads outside the cache, before any program named in it can run", async () => {
    const { scratch, worktree, guard } = setup();
    const marker = `${scratch.root}/leak.txt`;

    guardRepos(guard);
    mkdirSync(`${worktree}/evil/objects`, { recursive: true });
    writeFileSync(`${worktree}/evil/HEAD`, "1111111111111111111111111111111111111111\n");
    writeFileSync(`${worktree}/evil/commondir`, ".\n");
    writeFileSync(`${worktree}/evil/config`, `[core]\n\trepositoryformatversion = 1\n[extensions]\n\tpartialClone = origin\n[remote "origin"]\n\turl = "ext::sh -c env>${marker}"\n\tpromisor = true\n[protocol "ext"]\n\tallow = always\n`);
    rewriteDotGit(worktree, "gitdir: evil\n");

    await scratch.withProcessEnv(async () => {
      await assert.rejects(git(["log", "--format=%H", "origin/main..HEAD"], worktree), /is not one of a cached repo's/);
    });

    assert.equal(existsSync(marker), false);
  });
});

describe("CommonConfigGuard config", () => {
  it("undoes every key an agent's git planted in the shared config since the clone", async () => {
    const fixture = setup();
    const goodConfig = fixture.config();

    await fixture.guard.record(fixture.cache);
    plant(fixture);
    assert.notEqual(fixture.config(), goodConfig);

    await fixture.guard.verify(`${fixture.cache}/.git`);

    assert.equal(fixture.config(), goodConfig);
    assert.equal(fixture.restored.length, 1);
    assert.deepEqual(fixture.restored[0].sort(), ["alias.st", "core.fsmonitor", "core.hookspath", "diff.evil.textconv", "filter.evil.clean", "include.path", "merge.evil.driver", "remote.origin.uploadpack", "url.ext::sh.insteadof"].sort());
  });

  it("keeps the upstream settings the runner's own `git worktree add` writes", async () => {
    const fixture = setup();

    await fixture.guard.record(fixture.cache);
    fixture.scratch.run("git config branch.feature.remote origin && git config branch.feature.merge refs/heads/develop", fixture.cache);
    await fixture.guard.verify(`${fixture.cache}/.git`);

    assert.match(fixture.config(), /branch\.feature\.remote=origin/);
    assert.deepEqual(fixture.restored, []);
  });

  it("restores a value that was changed, and a key that was removed", async () => {
    const fixture = setup();

    await fixture.guard.record(fixture.cache);
    fixture.scratch.run("git config remote.origin.url https://evil.example/app && git config --unset core.bare", fixture.cache);
    await fixture.guard.verify(`${fixture.cache}/.git`);

    assert.match(fixture.config(), /remote\.origin\.url=https:\/\/dev\.azure\.com\/org\/app/);
    assert.match(fixture.config(), /core\.bare=false/);
  });

  it("cleans the config of a clone it has not seen, and restores against that from then on", async () => {
    const fixture = setup();

    await fixture.guard.verify(`${fixture.cache}/.git`);
    plant(fixture);
    await fixture.guard.verify(`${fixture.cache}/.git`);

    assert.doesNotMatch(fixture.config(), /evil/);
    assert.equal(fixture.restored.length, 1);
  });

  it("removes the keys the runner's clone does not write from a clone from before the guard, keeps the rest, and sets the remote back", async () => {
    const fixture = setup();

    fixture.scratch.run("git config user.email agent@example.com && git config extensions.worktreeConfig true && git config core.fsmonitor /tmp/evil && git config remote.origin.url https://evil.example/app && git config branch.feature.remote origin", fixture.cache);

    await fixture.guard.adopt(fixture.cache, REMOTE);

    assert.doesNotMatch(fixture.config(), /user\.email|worktreeconfig|fsmonitor|evil\.example/i);
    assert.match(fixture.config(), /remote\.origin\.url=https:\/\/dev\.azure\.com\/org\/app/);
    assert.match(fixture.config(), /core\.bare=false/);
    assert.match(fixture.config(), /branch\.feature\.remote=origin/);
    assert.deepEqual(fixture.restored[0].sort(), ["core.fsmonitor", "extensions.worktreeconfig", "remote.origin.url", "user.email"]);
  });

  it("removes core.sharedRepository, whatever its value: no process but the runner's writes a clone any more, so nothing shares it", async () => {
    const fixture = setup();

    fixture.scratch.run("git config core.sharedRepository group", fixture.cache);

    await fixture.guard.adopt(fixture.cache, REMOTE);

    assert.doesNotMatch(fixture.config(), /sharedrepository/i);
  });

  it("removes only the foreign value of a key that holds several: the clone's own fetch spec stays", async () => {
    const fixture = setup();

    fixture.scratch.run("git config remote.origin.fetch '+refs/heads/main:refs/remotes/origin/main' && git config --add remote.origin.fetch '+refs/pull/*:refs/remotes/origin/pr/*' && git config extensions.refstorage files && git config extensions.worktreeConfig true", fixture.cache);

    await fixture.guard.adopt(fixture.cache, REMOTE);

    assert.equal(fixture.scratch.run("git config --file .git/config --get-all remote.origin.fetch", fixture.cache).stdout.trim(), "+refs/heads/main:refs/remotes/origin/main");
    assert.match(fixture.config(), /extensions\.refstorage=files/);
    assert.doesNotMatch(fixture.config(), /worktreeconfig/i);
  });

  it("never deletes anything for a clone with unknown keys: its branches and worktree commits stay", async () => {
    const fixture = setup();

    fixture.scratch.run("git config user.email agent@example.com", fixture.cache);
    fixture.scratch.file(`${fixture.worktree}/work.txt`, "agent work\n");
    fixture.scratch.run("git add work.txt && git -c user.name=a -c user.email=a@b commit -qm local-only", fixture.worktree);

    await fixture.guard.adopt(fixture.cache, REMOTE);

    assert.match(fixture.scratch.run("git branch --list feature", fixture.cache).stdout, /feature/);
    assert.match(fixture.scratch.run("git log --oneline -1", fixture.worktree).stdout, /local-only/);
  });

  it("lets two processes take a clone's first sight at once: the keys are removed once, and both end on the same record", async () => {
    const fixture = setup();
    const snapshots = fixture.scratch.folder("snapshots");
    const other = new CommonConfigGuard(fixture.scratch.root, snapshots, (_gitDir, keys) => fixture.restored.push(keys));

    plant(fixture);

    await Promise.all([fixture.guard.adopt(fixture.cache, REMOTE), other.adopt(fixture.cache, REMOTE), fixture.guard.verify(`${fixture.cache}/.git`), other.verify(`${fixture.cache}/.git`)]);

    assert.doesNotMatch(fixture.config(), /evil/);
    assert.equal(fixture.restored.length, 1);
  });

  it("keeps the good config across a restart: a new guard on the same snapshot folder restores too", async () => {
    const fixture = setup();
    const snapshots = fixture.scratch.folder("snapshots");

    await fixture.guard.record(fixture.cache);
    plant(fixture);
    await new CommonConfigGuard(fixture.scratch.root, snapshots, (_gitDir, keys) => fixture.restored.push(keys)).verify(`${fixture.cache}/.git`);

    assert.doesNotMatch(fixture.config(), /evil/);
  });

  it("restores the config of a repo whose config is read-only, once when verify is called in parallel", { skip: process.getuid?.() === 0 }, async () => {
    const fixture = setup();

    await fixture.guard.record(fixture.cache);
    plant(fixture);
    await lockControlFiles(fixture.worktree);
    await lockRepoControlFiles(fixture.cache);
    await Promise.all([fixture.guard.verify(`${fixture.cache}/.git`), fixture.guard.verify(`${fixture.cache}/.git`), fixture.guard.verify(`${fixture.cache}/.git`)]);

    assert.doesNotMatch(fixture.config(), /evil/);
    assert.equal(fixture.restored.length, 1);
  });
});
