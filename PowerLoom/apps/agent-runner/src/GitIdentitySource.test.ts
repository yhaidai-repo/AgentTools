import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { promisify } from "node:util";
import { RepoCache, type RepoRef } from "@agenttools/runtime";
import { GitIdentitySource } from "./GitIdentitySource";
import { SandboxWorktreePrep } from "./SandboxWorktreePrep";
import { WorkspaceResolver } from "./WorkspaceResolver";

const run = promisify(execFile);
const SEED_IDENTITY = { GIT_AUTHOR_NAME: "Seed", GIT_AUTHOR_EMAIL: "seed@example.test", GIT_COMMITTER_NAME: "Seed", GIT_COMMITTER_EMAIL: "seed@example.test" };

let root = "";
let sourceWithIdentity = "";
let sourceWithoutIdentity = "";
let globalConfig = "";
let emptyConfig = "";

async function git(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<string> {
  const { stdout } = await run("git", args, { cwd, env: { ...process.env, ...env } });

  return stdout.trim();
}

async function sourceRepo(name: string, config: string[]): Promise<string> {
  const path = join(root, name);

  await mkdir(path, { recursive: true });
  await git(["init", "-q", "-b", "main"], path);

  for (let index = 0; index < config.length; index += 2) {
    await git(["config", config[index], config[index + 1]], path);
  }

  await writeFile(join(path, "readme.md"), "# source\n");
  await git(["add", "--all"], path);
  await git(["-c", "commit.gpgsign=false", "commit", "-q", "-m", "first"], path, SEED_IDENTITY);

  return path;
}

function repoAt(remoteUrl: string): RepoRef {
  return { name: "app", remoteUrl, defaultBranch: "main" };
}

describe("GitIdentitySource", () => {
  before(async () => {
    root = await mkdtemp(join(tmpdir(), "runner-identity-"));
    sourceWithIdentity = await sourceRepo("with-identity", ["user.name", "Repo Owner", "user.email", "owner@repo.test"]);
    sourceWithoutIdentity = await sourceRepo("without-identity", []);
    globalConfig = join(root, "global.gitconfig");
    emptyConfig = join(root, "empty.gitconfig");
    await writeFile(globalConfig, "[user]\n\tname = Global User\n\temail = global@example.test\n[commit]\n\tgpgsign = true\n[include]\n\tpath = C:/does/not/exist\n");
    await writeFile(emptyConfig, "");
  });

  after(() => rm(root, { recursive: true, force: true }));

  it("takes the identity of the source repo's own config before the global one", async () => {
    const identity = await new GitIdentitySource(globalConfig).of(repoAt(sourceWithIdentity));

    assert.deepEqual(identity, { name: "Repo Owner", email: "owner@repo.test" });
  });

  it("takes the global identity when the source repo has none, and for a remote repo", async () => {
    const source = new GitIdentitySource(globalConfig);

    assert.deepEqual(await source.of(repoAt(sourceWithoutIdentity)), { name: "Global User", email: "global@example.test" });
    assert.deepEqual(await source.of(repoAt("https://dev.azure.com/org/project/_git/app")), { name: "Global User", email: "global@example.test" });
  });

  it("falls back on each value on its own, as git does", async () => {
    const emailOnly = await sourceRepo("email-only", ["user.email", "work@repo.test"]);

    assert.deepEqual(await new GitIdentitySource(globalConfig).of(repoAt(emailOnly)), { name: "Global User", email: "work@repo.test" });
  });

  it("finds no identity when neither the repo nor the global config has one, and never makes one up", async () => {
    assert.equal(await new GitIdentitySource(emptyConfig).of(repoAt(sourceWithoutIdentity)), null);
    assert.equal(await new GitIdentitySource(join(root, "missing.gitconfig")).of(repoAt(sourceWithoutIdentity)), null);
    assert.equal(await new GitIdentitySource(null).of(repoAt("https://dev.azure.com/org/project/_git/app")), null);
  });

  it("makes a run worktree's commits carry the identity read from the repo config", async () => {
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 60 });
    const resolver = new WorkspaceResolver(cache, { prepare: async () => SEED_IDENTITY, extensionsOf: async () => ({ plugins: [], skills: [], agents: {}, settings: {} }) }, { worktreeRoot: join(root, "worktrees"), gsdCore: null, identities: new GitIdentitySource(globalConfig), sandboxPrep: new SandboxWorktreePrep() }, { current: null }, { current: null });
    const repo = repoAt(sourceWithIdentity);

    const resolved = await resolver.resolve({ runId: "run-1", model: { provider: "anthropic", model: "m", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 1, timeoutMs: 1000 }, workspace: { repo, branch: "feature/1-x", baseBranch: "main", gsd: false } });
    const worktree = resolved.request.cwd ?? "";

    await writeFile(join(worktree, "change.md"), "changed by a run\n");
    await git(["add", "--all"], worktree);
    await git(["-c", "commit.gpgsign=false", "commit", "-q", "-m", "run commit"], worktree, resolved.request.env);
    await resolved.release();

    assert.equal(await git(["log", "-1", "--format=%an <%ae>|%cn <%ce>"], worktree), "Repo Owner <owner@repo.test>|Repo Owner <owner@repo.test>");
  });
});
