import assert from "node:assert/strict";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { AgentExtensions, AgentRequest, BaseFileRead, OpenedRunRepo, RepoRef, RunRepoRecord, WorktreeGitDirs } from "@agenttools/runtime";
import type { GitIdentityEnv } from "./models/GitIdentityEnv";
import type { GsdWorktreeOptions } from "./models/GsdWorktreeOptions";
import type { WorkspaceRepos } from "./models/WorkspaceRepos";
import { SandboxWorktreePrep } from "./SandboxWorktreePrep";
import { WorkspaceResolver } from "./WorkspaceResolver";

// A file mode does not stop the root user.
const isRoot = process.getuid?.() === 0;
const repo: RepoRef = { name: "app", remoteUrl: "https://dev.azure.com/org/app", defaultBranch: "main" };
const identity = { name: "Ada User", email: "ada@example.test" };
const env: GitIdentityEnv = { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" };
const roots: string[] = [];

// The cache's repo and the branch's worktree as git lays them out: the worktree's `.git` file names its git dir, whose
// `commondir` names the repo's own.
class FakeRepos implements WorkspaceRepos {
  constructor(private readonly cacheGit: string) {}

  async acquire(): Promise<Record<string, string>> {
    return { app: "abc" };
  }

  release(): void {}

  async recordForeignRefs(): Promise<void> {}

  async openRunRepo(): Promise<OpenedRunRepo> {
    throw new Error("these tests run no sandbox");
  }

  async markRunRepoDone(): Promise<void> {}
  async parkRunImport(): Promise<void> {}
  async pendingRunImport(): Promise<RunRepoRecord[]> { return []; }

  async controlFilesChangedSince(): Promise<string[]> {
    return [];
  }

  async readBaseFile(): Promise<BaseFileRead> {
    return { found: false, reason: "none in these tests" };
  }

  async restoreForeignRefs(): Promise<string[]> {
    return [];
  }

  async heldReason(): Promise<string | null> {
    return null;
  }

  async releaseWhenNothingUnsaved(): Promise<string | null> {
    return null;
  }

  async worktreeGitDirs(): Promise<WorktreeGitDirs | null> {
    return { commonDir: this.cacheGit, adminDir: join(this.cacheGit, "worktrees", "wt") };
  }

  // The repo is cloned once; later runs find its config and hooks as they are.
  private writeOnce(file: string, content: string): void {
    if (!existsSync(file)) {
      write(file, content);
    }
  }

  async followRemoteBranch(): Promise<void> {}

  async hasRemoteBranch(): Promise<boolean> {
    return false;
  }

  async fetchBase(): Promise<void> {}

  async isBasedOn(): Promise<boolean> {
    return true;
  }

  async openBranchWorktree(_repo: RepoRef, _base: string, _branch: string, path: string): Promise<void> {
    const gitDir = join(this.cacheGit, "worktrees", "wt");

    write(join(gitDir, "commondir"), "../..\n");
    this.writeOnce(join(this.cacheGit, "config"), "[core]\n");
    this.writeOnce(join(this.cacheGit, "hooks", "pre-commit.sample"), "#!/bin/sh\n");
    write(join(path, ".git"), `gitdir: ${gitDir}\n`);
    write(join(path, "src", "app.ts"), "export {};\n");
  }
}

// What the installer writes into the worktree on every run, the planning config included.
class FakeGsd {
  async prepare(options: GsdWorktreeOptions): Promise<GitIdentityEnv> {
    write(join(options.worktree, ".claude", "settings.local.json"), "{}\n");
    write(join(options.worktree, ".claude", "hooks", "gsd-hook.js"), "// hook\n");
    write(join(options.worktree, ".claude", "gsd-core", "bin", "gsd-tools.cjs"), "// tool\n");
    write(join(options.worktree, ".planning", "config.json"), "{}\n");

    return env;
  }

  async extensionsOf(): Promise<AgentExtensions> {
    return { plugins: [], skills: [], agents: {}, settings: {} };
  }
}

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function isWritable(path: string): boolean {
  try {
    accessSync(path, constants.W_OK);

    return true;
  } catch {
    return false;
  }
}

function setup(): { resolver: WorkspaceResolver; worktree: string; cacheGit: string } {
  const root = mkdtempSync(join(tmpdir(), "workspace-control-"));
  const worktree = join(root, "worktrees", "app", "feature-1-totals");
  const cacheGit = join(root, "cache", "app", ".git");

  roots.push(root);

  return { cacheGit, resolver: new WorkspaceResolver(new FakeRepos(cacheGit), new FakeGsd(), { worktreeRoot: join(root, "worktrees"), gsdCore: "gsd-core", identities: { of: async () => identity }, sandboxPrep: new SandboxWorktreePrep() }, { current: null }, { current: null }), worktree };
}

function request(gsd: boolean): AgentRequest {
  return { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 }, workspace: { repo, branch: "feature/1-totals", baseBranch: "develop", gsd } };
}

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("WorkspaceResolver control files", { skip: isRoot ? "the root user is not stopped by file modes" : false }, () => {
  it("hands a GSD worktree over with its settings, hooks, GSD tool and git pointer read-only and the planning folder writable", async () => {
    const { resolver, worktree } = setup();

    await resolver.resolve(request(true));

    for (const file of [".claude/settings.local.json", ".claude/hooks/gsd-hook.js", ".claude/gsd-core/bin/gsd-tools.cjs", ".git"]) {
      assert.equal(isWritable(join(worktree, file)), false, file);
    }

    assert.equal(isWritable(join(worktree, ".planning", "config.json")), true);
    assert.equal(isWritable(join(worktree, "src", "app.ts")), true);
  });

  it("locks the git pointer of a worktree without GSD too, and leaves the cached repo's own files to the repo cache", async () => {
    const { resolver, worktree, cacheGit } = setup();

    await resolver.resolve(request(false));

    assert.equal(isWritable(join(worktree, ".git")), false);
    assert.equal(isWritable(join(cacheGit, "config")), true);
  });

  it("lets a second run on the same repo open its worktree while the first run's is locked", async () => {
    const { resolver, worktree } = setup();
    const other = { ...request(false), runId: "run-2", workspace: { repo, branch: "feature/2-other", baseBranch: "develop", gsd: false } };

    await resolver.resolve(request(false));
    await resolver.resolve(other);

    assert.equal(isWritable(join(worktree, ".git")), false);
  });

  it("lets the next run of the same branch prepare the worktree again over the locked files", async () => {
    const { resolver, worktree } = setup();

    await resolver.resolve(request(true));
    await resolver.resolve(request(true));

    assert.equal(isWritable(join(worktree, ".claude", "settings.local.json")), false);
    assert.equal(isWritable(join(worktree, ".planning", "config.json")), true);
  });
});
