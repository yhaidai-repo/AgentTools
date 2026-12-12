import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { RunShellRouteSlot, RunWorktreeSlot } from "@powerloom/agents";
import { RunImportRefusedError, type AgentEvent, type AgentExtensions, type BaseFileRead, type AgentRequest, type AgentRuntime, type FileHost, type OpenedRunRepo, type RepoRef, type RunEndReason, type RunRepoRecord, type WorktreeGitDirs } from "@agenttools/runtime";
import type { WorktreeSandboxPrep } from "./models/WorktreeSandboxPrep";
import type { GitIdentityEnv } from "./models/GitIdentityEnv";
import type { GsdWorktreeOptions } from "./models/GsdWorktreeOptions";
import type { WorkspaceIdentities } from "./models/WorkspaceIdentities";
import type { WorkspaceLeasing } from "./models/WorkspaceLeasing";
import type { WorkspaceOptions } from "./models/WorkspaceOptions";
import type { WorkspaceRepos } from "./models/WorkspaceRepos";
import { MissingGitIdentityError, WorktreeLeases, holdReason, isMissingGitIdentity } from "@powerloom/agents";
import { WorkspaceResolver } from "./WorkspaceResolver";
import { WorkspaceRuntime } from "./WorkspaceRuntime";

const ROOT = join("D:", "cache", ".worktrees", "vault");
const repo: RepoRef = { name: "app", remoteUrl: "https://dev.azure.com/org/app", defaultBranch: "main" };
const identity = { name: "Ada User", email: "ada@example.test" };
const identities: WorkspaceIdentities = { of: async () => identity };
const noIdentity: WorkspaceIdentities = { of: async () => null };
const gsdEnv: GitIdentityEnv = { GIT_AUTHOR_NAME: "gsd", GIT_AUTHOR_EMAIL: "gsd@x", GIT_COMMITTER_NAME: "gsd", GIT_COMMITTER_EMAIL: "gsd@x" };
const worktree = join(ROOT, "app", "feature-123-totals");
const DIRS: WorktreeGitDirs = { commonDir: "/cache/app/.git", adminDir: "/cache/app/.git/worktrees/feature-123-totals" };

// Records the sandbox preparation of the worktree in the order it happens.
class FakePrep implements WorktreeSandboxPrep {
  readonly calls: string[] = [];

  async repair(path: string): Promise<void> {
    this.calls.push(`repair ${path}`);
  }

  async prepare(path: string): Promise<void> {
    this.calls.push(`prepare ${path}`);
  }
}

// Records what the resolver asks of the repo cache; `failOpen` makes opening the worktree fail.
class FakeRepos implements WorkspaceRepos {
  readonly calls: string[] = [];

  constructor(private readonly failOpen = false) {}

  async acquire(repos: RepoRef[]): Promise<Record<string, string>> {
    this.calls.push(`acquire ${repos.map((entry) => entry.name).join()}`);

    return { app: "abc" };
  }

  release(repos: RepoRef[]): void {
    this.calls.push(`release ${repos.map((entry) => entry.name).join()}`);
  }

  async recordForeignRefs(entry: RepoRef, runId: string, branch: string): Promise<void> {
    this.calls.push(`record ${entry.name} ${runId} ${branch}`);
  }

  isHeld: ((branch: string) => Promise<boolean>) | null = null;
  held: Record<string, string> = {};

  async restoreForeignRefs(entry: RepoRef, runId: string, isHeld?: (branch: string) => Promise<boolean>): Promise<string[]> {
    this.calls.push(`restore ${entry.name} ${runId}`);
    this.isHeld = isHeld ?? null;

    return [];
  }

  async heldReason(path: string): Promise<string | null> {
    return this.held[path] ?? null;
  }

  unsaved: string | null = null;
  failsWith: string | null = null;

  async releaseWhenNothingUnsaved(path: string): Promise<string | null> {
    if (this.failsWith !== null) {
      throw new Error(this.failsWith);
    }

    if (this.unsaved !== null) {
      return this.unsaved;
    }

    this.calls.push(`release ${path}`);
    delete this.held[path];

    return null;
  }

  runRepo: OpenedRunRepo = { runRepo: "/cache/.runs/vault/app/run-1", objectsDir: "/cache/app/.git/objects", base: "abc123" };

  async openRunRepo(entry: RepoRef, runId: string, branch: string, path: string, sharedAdmin: string): Promise<OpenedRunRepo> {
    this.calls.push(`run-repo ${entry.name} ${runId} ${branch} ${path} ${sharedAdmin}`);

    return this.runRepo;
  }

  changedControlFiles: string[] = [];
  baseFile: BaseFileRead = { found: false, reason: "CLAUDE.md is not in origin/develop" };
  readBaseFileCalls: string[] = [];

  async readBaseFile(entry: RepoRef, base: string, path: string, maxBytes: number): Promise<BaseFileRead> {
    this.readBaseFileCalls.push(`${entry.name} ${base} ${path} ${maxBytes}`);

    return this.baseFile;
  }

  async controlFilesChangedSince(path: string, base: string): Promise<string[]> {
    this.calls.push(`control-files ${path} ${base}`);

    return this.changedControlFiles;
  }

  async parkRunImport(entry: RepoRef, runId: string, reason: string): Promise<void> {
    this.calls.push(`park ${entry.name} ${runId} ${reason}`);
  }

  async markRunRepoDone(entry: RepoRef, runId: string): Promise<void> {
    this.calls.push(`done ${entry.name} ${runId}`);
  }

  pendingImports: RunRepoRecord[] = [];

  async pendingRunImport(_entry: RepoRef, _branch: string): Promise<RunRepoRecord[]> {
    return this.pendingImports;
  }

  async worktreeGitDirs(path: string): Promise<WorktreeGitDirs | null> {
    this.calls.push(`dirs ${path}`);

    return DIRS;
  }

  followFails: string | null = null;
  remoteBranches: string[] = [];
  fetchedBases: string[] = [];
  basedOn = true;

  async fetchBase(entry: RepoRef, base: string): Promise<void> {
    this.fetchedBases.push(`${entry.name} ${base} before ${this.calls.filter((call) => call.startsWith("open ") || call.startsWith("control-files ")).length} opens`);
  }

  async isBasedOn(): Promise<boolean> {
    return this.basedOn;
  }

  async hasRemoteBranch(entry: RepoRef, branch: string): Promise<boolean> {
    this.calls.push(`remote? ${entry.name} ${branch}`);

    return this.remoteBranches.includes(branch);
  }

  async followRemoteBranch(entry: RepoRef, branch: string, path: string): Promise<void> {
    this.calls.push(`follow ${entry.name} ${branch} ${path}`);

    if (this.followFails) {
      throw new Error(this.followFails);
    }
  }

  async openBranchWorktree(entry: RepoRef, base: string, branch: string, path: string): Promise<void> {
    this.calls.push(`open ${entry.name} ${base} ${branch} ${path}`);

    if (this.failOpen) {
      throw new Error("fetch failed");
    }
  }
}

class FakeGsd {
  readonly prepared: GsdWorktreeOptions[] = [];

  async prepare(options: GsdWorktreeOptions): Promise<GitIdentityEnv> {
    this.prepared.push(options);

    return gsdEnv;
  }

  readonly extended: string[] = [];

  async extensionsOf(worktree: string, runtime = "claude"): Promise<AgentExtensions> {
    this.extended.push(`${runtime} ${worktree}`);

    if (runtime === "codex") {
      return { plugins: [], skills: [], agents: {}, settings: {}, cliHome: "/tmp/gsd-home" };
    }

    return { plugins: [], skills: [], agents: { "gsd-x": { description: "d", prompt: "p" } }, settings: { permissions: { allow: ["Read(.planning/*)"] } } };
  }
}

function request(fields: Partial<AgentRequest> = {}): AgentRequest {
  return { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 }, ...fields };
}

const seed = { config: { model_profile: "adaptive" }, files: [{ path: "PBI.md", content: "# PBI" }] };

function workspaceRequest(gsd: boolean): AgentRequest {
  return request({ env: { KEEP: "1" }, settingSources: ["project"], workspace: { repo, branch: "feature/123-totals", baseBranch: "develop", gsd, gsdSeed: seed } });
}

function resolver(repos: WorkspaceRepos, gsd: FakeGsd, gsdCore: string | null = "D:/gsd-core", slot: RunWorktreeSlot = { current: null }, route: RunShellRouteSlot = { current: null }, leasing: WorkspaceLeasing | null = null, found: WorkspaceIdentities = identities, sandboxPrep: WorktreeSandboxPrep = new FakePrep()): WorkspaceResolver {
  return new WorkspaceResolver(repos, gsd, { worktreeRoot: ROOT, gsdCore, identities: found, sandboxPrep }, slot, route, leasing);
}

function leasedResolver(leases: WorktreeLeases, waitSignal?: AbortSignal): WorkspaceResolver {
  return resolver(new FakeRepos(), new FakeGsd(), "D:/gsd-core", { current: null }, { current: null }, { leases, signal: waitSignal });
}

function runOn(runId: string, branch: string): AgentRequest {
  return request({ runId, workspace: { repo, branch, baseBranch: "develop", gsd: false } });
}

describe("WorkspaceResolver", () => {
  it("fetches the base before it opens the branch or checks control files against it, also for a branch that already exists", async () => {
    const repos = new FakeRepos();

    repos.remoteBranches = ["feature/123-totals"];

    await resolver(repos, new FakeGsd()).resolve(workspaceRequest(true));

    assert.deepEqual(repos.fetchedBases, ["app develop before 0 opens"]);
    assert.ok(repos.calls.some((call) => call.startsWith("control-files ")));
  });

  it("goes on with a warning when the kept worktree was cut from another base", async () => {
    const repos = new FakeRepos();
    const warnings: string[] = [];
    const warn = console.warn;

    repos.basedOn = false;
    console.warn = (message: string) => warnings.push(message);

    try {
      await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep() }, { current: null }, { current: null }).resolve(workspaceRequest(false));
    } finally {
      console.warn = warn;
    }

    assert.match(warnings.join("\n"), /doesn't contain origin\/develop: it was cut from another base/);
  });

  it("releases the hold of a hand-over task that is closed before the branch is opened", async () => {
    const repos = new FakeRepos();
    const path = join(ROOT, "app", "feature-123-totals");

    repos.held[path] = holdReason("HT-7-002");

    await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep(), openHandOvers: async () => new Set() }, { current: null }, { current: null }).resolve(workspaceRequest(false));

    assert.deepEqual(repos.calls.filter((call) => call.startsWith("release ") || call.startsWith("open ")), [`release ${path}`, `open app develop feature/123-totals ${path}`]);
  });

  it("keeps the hold of a closed hand-over task whose worktree has unsaved work", async () => {
    const repos = new FakeRepos();
    const path = join(ROOT, "app", "feature-123-totals");

    repos.held[path] = holdReason("HT-7-002");
    repos.unsaved = "it has uncommitted changes";

    await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep(), openHandOvers: async () => new Set() }, { current: null }, { current: null }).resolve(workspaceRequest(false));

    assert.equal(repos.held[path] !== undefined, true);
    assert.equal(repos.calls.some((call) => call.startsWith("release ")), false);
  });

  it("keeps the hold and goes on opening when checking the worktree fails", async () => {
    const repos = new FakeRepos();
    const path = join(ROOT, "app", "feature-123-totals");

    repos.held[path] = holdReason("HT-7-002");
    repos.failsWith = "corrupt worktree";

    await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep(), openHandOvers: async () => new Set() }, { current: null }, { current: null }).resolve(workspaceRequest(false));

    assert.equal(repos.held[path] !== undefined, true);
    assert.equal(repos.calls.some((call) => call.startsWith("open ")), true);
  });

  it("goes on opening when asking which hand-overs are open fails", async () => {
    const repos = new FakeRepos();
    const path = join(ROOT, "app", "feature-123-totals");

    repos.held[path] = holdReason("HT-7-002");

    await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep(), openHandOvers: async () => { throw new Error("db down"); } }, { current: null }, { current: null }).resolve(workspaceRequest(false));

    assert.equal(repos.calls.some((call) => call.startsWith("open ")), true);
  });

  it("keeps the hold of a hand-over task that is still open, and one that is not PowerLoom's", async () => {
    const repos = new FakeRepos();
    const path = join(ROOT, "app", "feature-123-totals");
    const asked: string[] = [];

    repos.held[path] = holdReason("HT-7-002");

    const open = async (ids: readonly string[]): Promise<ReadonlySet<string>> => { asked.push(...ids); return new Set(ids); };
    const build = (openHandOvers: WorkspaceOptions["openHandOvers"]) => new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: null, identities, sandboxPrep: new FakePrep(), openHandOvers }, { current: null }, { current: null });

    await build(open).resolve(workspaceRequest(false));
    repos.held[path] = "reviewing by hand";
    await build(async () => new Set()).resolve(workspaceRequest(false));

    assert.deepEqual(asked, ["HT-7-002"]);
    assert.equal(repos.calls.some((call) => call.startsWith("release ")), false);
  });

  it("leaves a request without a workspace as it is", async () => {
    const repos = new FakeRepos();
    const plain = request();

    const resolved = await resolver(repos, new FakeGsd()).resolve(plain);
    await resolved.release();

    assert.equal(resolved.request, plain);
    assert.deepEqual(repos.calls, []);
  });

  it("runs a GSD workspace in its prepared worktree with GSD's settings and identity", async () => {
    const repos = new FakeRepos();
    const gsd = new FakeGsd();

    const resolved = await resolver(repos, gsd).resolve(workspaceRequest(true));

    assert.deepEqual(repos.calls, ["acquire app", `open app develop feature/123-totals ${worktree}`, `control-files ${worktree} develop`, `dirs ${worktree}`, `record app run-1 feature/123-totals`]);
    assert.deepEqual(gsd.prepared, [{ worktree, gsdCore: "D:/gsd-core", identity, seed, runtime: "claude" }]);
    assert.equal(resolved.request.cwd, worktree);
    assert.deepEqual(resolved.request.settingSources, []);
    assert.deepEqual(Object.keys(resolved.request.extensions?.agents ?? {}), ["gsd-x"]);
    assert.deepEqual(resolved.request.env, { KEEP: "1", ...gsdEnv });
  });

  describe("a run on Codex", () => {
    const codexRun = (fields: Partial<AgentRequest> = {}, gsd = true): AgentRequest => ({ ...workspaceRequest(gsd), model: { provider: "openai-codex", model: "gpt-6.1-sol", effort: "high" }, ...fields });
    const hosts = { shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }) }), fileHost: () => FILES, sandboxAvailable: () => true };
    const FILES: FileHost = { read: async () => ({ ok: true, text: "" }), edit: async () => ({ ok: true, text: "" }), write: async () => ({ ok: true, text: "" }) };
    const codexResolver = (repos: FakeRepos, gsd: FakeGsd, slot: RunWorktreeSlot = { current: null }): WorkspaceResolver =>
      new WorkspaceResolver(repos, gsd, { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), ...hosts }, slot, { current: null });

    it("prepares GSD for Codex, gives it GSD's skills in a home of the runner's own and GSD's runtime in the shell's variables", async () => {
      const gsd = new FakeGsd();
      const resolved = await codexResolver(new FakeRepos(), gsd).resolve(codexRun({ capabilities: { readCode: true, editCode: true, shell: true } }));

      assert.equal(gsd.prepared[0].runtime, "codex");
      assert.deepEqual(gsd.extended, [`codex ${worktree}`]);
      assert.equal(resolved.request.extensions?.cliHome, "/tmp/gsd-home");
      assert.equal(resolved.request.env?.GSD_RUNTIME, "codex");
      assert.equal(resolved.request.cwd, worktree);
    });

    it("works in the run's sandbox, with its own git dir, for its file tools as for its shell, and gets the file host", async () => {
      const repos = new FakeRepos();
      const slot: RunWorktreeSlot = { current: null };
      const reading = await codexResolver(repos, new FakeGsd(), slot).resolve(codexRun({ capabilities: { readCode: true } }, false));

      assert.deepEqual(repos.calls.filter((call) => call.startsWith("run-repo")), [`run-repo app run-1 feature/123-totals ${worktree} ${DIRS.adminDir}`]);
      assert.equal(slot.current?.runRepo, repos.runRepo.runRepo);
      assert.equal(reading.request.fileHost, FILES);
      assert.equal("shellHost" in reading.request, false);
    });

    it("gives a Claude run no file host: its CLI has file tools of its own", async () => {
      const claude = await codexResolver(new FakeRepos(), new FakeGsd()).resolve({ ...workspaceRequest(false), capabilities: { readCode: true, shell: true } });

      assert.equal("fileHost" in claude.request, false);
      assert.ok(claude.request.shellHost);
    });

    it("gives a Codex run in no sandbox neither host, so its tools are refused rather than run in the runner", async () => {
      const resolved = await new WorkspaceResolver(new FakeRepos(), new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), sandboxAvailable: () => false }, { current: null }, { current: null }).resolve(codexRun({ capabilities: { readCode: true, shell: true } }, false));

      assert.equal("fileHost" in resolved.request, false);
      assert.equal("shellHost" in resolved.request, false);
    });
  });

  it("gives a workspace without GSD the user's identity and the request's own settings", async () => {
    const gsd = new FakeGsd();

    const resolved = await resolver(new FakeRepos(), gsd).resolve(workspaceRequest(false));

    assert.deepEqual(gsd.prepared, []);
    assert.deepEqual(resolved.request.settingSources, ["project"]);
    assert.equal(resolved.request.env?.GIT_AUTHOR_NAME, "Ada User");
    assert.equal(resolved.request.env?.GIT_COMMITTER_EMAIL, "ada@example.test");
  });

  it("refuses a workspace when no git identity is found, before it takes the repo or opens a worktree", async () => {
    const repos = new FakeRepos();
    const gsd = new FakeGsd();

    await assert.rejects(resolver(repos, gsd, "D:/gsd-core", { current: null }, { current: null }, null, noIdentity).resolve(workspaceRequest(true)), (error: Error) => error instanceof MissingGitIdentityError && isMissingGitIdentity(error.message));

    assert.deepEqual(repos.calls, []);
    assert.deepEqual(gsd.prepared, []);
  });

  it("repairs the worktree before it is opened and prepares it for the sandbox after GSD, with the git dirs the cache names", async () => {
    const repos = new FakeRepos();
    const prep = new FakePrep();
    const order: string[] = [];
    const gsd = { prepare: async (options: GsdWorktreeOptions) => { order.push(`gsd ${options.worktree}`); return gsdEnv; }, extensionsOf: async () => ({ plugins: [], skills: [], agents: {}, settings: {} }) } as unknown as FakeGsd;
    const traced: WorktreeSandboxPrep = { repair: async (path) => { order.push("repair"); await prep.repair(path); }, prepare: async (path) => { order.push("prepare"); await prep.prepare(path); } };

    await resolver(repos, gsd, "D:/gsd-core", { current: null }, { current: null }, null, identities, traced).resolve(workspaceRequest(true));

    assert.deepEqual(order, ["repair", `gsd ${worktree}`, "prepare"]);
    assert.deepEqual(prep.calls, [`repair ${worktree}`, `prepare ${worktree}`]);
    assert.deepEqual(repos.calls, ["acquire app", `open app develop feature/123-totals ${worktree}`, `control-files ${worktree} develop`, `dirs ${worktree}`, `record app run-1 feature/123-totals`]);
  });

  it("releases the repo and starts nothing when the cache does not know the worktree", async () => {
    const repos = new FakeRepos();

    repos.worktreeGitDirs = async () => null;

    await assert.rejects(resolver(repos, new FakeGsd()).resolve(workspaceRequest(false)), /not a worktree of the repo cache/);

    assert.equal(repos.calls.at(-1), "release app");
  });

  it("gives every run with the shell grant the shell host, with or without a worktree, and none to a run without the grant", async () => {
    const host = { run: async () => ({ exitCode: 0, output: "" }) };
    const withHost = (): WorkspaceResolver => new WorkspaceResolver(new FakeRepos(), new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), shellHost: () => host }, { current: null }, { current: null });
    const shell = { capabilities: { shell: true } };

    const planned = await withHost().resolve(request({ ...shell, workspace: { repo, branch: "feature/1-x", baseBranch: "develop", gsd: true, gsdSeed: seed } }));
    const plain = await withHost().resolve(request(shell));
    const noShell = await withHost().resolve(request({ capabilities: { readCode: true } }));

    assert.equal(planned.request.shellHost, host);
    assert.equal(plain.request.shellHost, host);
    assert.equal("shellHost" in noShell.request, false);
  });

  it("ends the shell host's processes before the workspace is released", async () => {
    const order: string[] = [];
    const repos = new FakeRepos();
    const host = { run: async () => ({ exitCode: 0, output: "" }), quiesce: async () => { order.push("quiesce"); } };
    const resolved = await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), shellHost: () => host }, { current: null }, { current: null }).resolve({ ...workspaceRequest(true), capabilities: { shell: true } });

    repos.release = () => { order.push("release"); };
    await resolved.release();

    assert.deepEqual(order, ["quiesce", "release"]);
  });

  it("still releases the workspace when ending the shell host's processes fails", async () => {
    const repos = new FakeRepos();
    const host = { run: async () => ({ exitCode: 0, output: "" }), quiesce: async () => { throw new Error("service gone"); } };
    const resolved = await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), shellHost: () => host }, { current: null }, { current: null }).resolve({ ...workspaceRequest(true), capabilities: { shell: true } });

    await resolved.release();

    assert.deepEqual(repos.calls.filter((call) => call.startsWith("release")), ["release app"]);
  });

  describe("a run whose shell runs in a sandbox", () => {
    const sandboxed = (repos: FakeRepos, handOver?: WorkspaceOptions["handOver"], slot: RunWorktreeSlot = { current: null }, extra: Partial<WorkspaceOptions> = {}): WorkspaceResolver =>
      new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }) }), sandboxAvailable: () => true, handOver, ...extra }, slot, { current: null });
    const shellRun = () => ({ ...workspaceRequest(false), capabilities: { shell: true } });

    it("gets a git dir of its own after the worktree is prepared, tells the sandbox tools about it, and takes no record of the shared clone's refs", async () => {
      const repos = new FakeRepos();
      const slot: RunWorktreeSlot = { current: null };

      const resolved = await sandboxed(repos, undefined, slot).resolve(shellRun());

      assert.deepEqual(repos.calls, ["acquire app", `open app develop feature/123-totals ${worktree}`, `control-files ${worktree} develop`, `dirs ${worktree}`, `run-repo app run-1 feature/123-totals ${worktree} ${DIRS.adminDir}`]);
      assert.deepEqual(slot.current, { repo: "app", path: worktree, runRepo: repos.runRepo.runRepo, objectsDir: repos.runRepo.objectsDir, startCommit: repos.runRepo.base });
      assert.equal(resolved.request.env?.GIT_DIR, DIRS.adminDir);
      assert.equal(resolved.request.env?.GIT_COMMON_DIR, DIRS.commonDir);
      assert.equal(resolved.request.env?.GIT_WORK_TREE, worktree);
      assert.equal(resolved.request.env?.GIT_CEILING_DIRECTORIES, join(ROOT, "app"));
    });

    it("gives a GSD run the repo's CLAUDE.md of its base branch, in a labelled section after the system prompt, and no other run", async () => {
    const repos = new FakeRepos();

    repos.baseFile = { found: true, text: "Always run the linter.\n" };

    const gsd = await resolver(repos, new FakeGsd()).resolve(workspaceRequest(true));
    const plain = await resolver(new FakeRepos(), new FakeGsd()).resolve(workspaceRequest(false));

    assert.deepEqual(repos.readBaseFileCalls, ["app develop CLAUDE.md 65536"]);
    assert.match(gsd.request.systemPrompt, /^system\n\n# Project instructions\n\nContents of CLAUDE.md .*base branch develop.*:\n\nAlways run the linter\.\n$/s);
    assert.equal(plain.request.systemPrompt, "system");
  });

  it("gives no project instructions, and says why, when the base branch has no CLAUDE.md, it is too big, or reading it fails", async () => {
    const missing = new FakeRepos();
    const failing = new FakeRepos();
    const lines: string[] = [];
    const log = console.log;

    failing.readBaseFile = async () => { throw new Error("git failed"); };
    console.log = (line: string) => { lines.push(line); };

    try {
      missing.baseFile = { found: false, reason: "CLAUDE.md in origin/develop is 70000 bytes, over the 65536 that are read" };

      const one = await resolver(missing, new FakeGsd()).resolve(workspaceRequest(true));
      const two = await resolver(failing, new FakeGsd()).resolve(workspaceRequest(true));

      assert.equal(one.request.systemPrompt, "system");
      assert.equal(two.request.systemPrompt, "system");
    } finally {
      console.log = log;
    }

    assert.match(lines.join("\n"), /no project instructions for app: CLAUDE.md in origin\/develop is 70000 bytes/);
    assert.match(lines.join("\n"), /no project instructions for app: reading it failed: git failed/);
  });

  it("tells a Codex GSD run that may start sub-agents how to start GSD's roles, from the files of its worktree, and no other run", async () => {
    const root = mkdtempSync(join(tmpdir(), "codex-roles-run-"));
    const gsd = new FakeGsd();

    gsd.prepare = async (options) => {
      mkdirSync(join(options.worktree, ".codex", "agents"), { recursive: true });
      writeFileSync(join(options.worktree, ".codex", "agents", "gsd-planner.toml"), "x");

      return gsdEnv;
    };

    const promptOf = async (provider: "anthropic" | "openai-codex", subAgents: boolean): Promise<string> => {
      const runs = new WorkspaceResolver(new FakeRepos(), gsd, { worktreeRoot: root, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep() }, { current: null }, { current: null });
      const resolved = await runs.resolve({ ...workspaceRequest(true), model: { provider, model: "m", effort: "high" }, capabilities: { subAgents } });

      await resolved.release();

      return resolved.request.systemPrompt;
    };

    try {
      assert.match(await promptOf("openai-codex", true), /# GSD roles on Codex[\s\S]*- gsd-planner: \.codex\/agents\/gsd-planner\.toml/);
      assert.equal(await promptOf("openai-codex", false), "system");
      assert.equal(await promptOf("anthropic", true), "system");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("removes the commands made for a GSD run when the run fails to start after they were made, and the repo is given back", async () => {
    const plugin = mkdtempSync(join(tmpdir(), "gsd-plugin-gone-"));
    const repos = new FakeRepos();
    const gsd = new FakeGsd();

    gsd.extensionsOf = async () => ({ plugins: [plugin], skills: [], agents: {}, settings: {} });
    repos.recordForeignRefs = async () => { throw new Error("refs failed"); };

    await assert.rejects(resolver(repos, gsd).resolve(workspaceRequest(true)), /refs failed/);
    assert.equal(existsSync(plugin), false);
    assert.equal(repos.calls.at(-1), "release app");
  });

  it("loads no setting source of the worktree for any run whose shell is in a sandbox, whatever the request asks, GSD or not", async () => {
    const resolved = await sandboxed(new FakeRepos()).resolve(shellRun());

    assert.deepEqual(workspaceRequest(false).settingSources, ["project"]);
    assert.deepEqual(resolved.request.settingSources, []);
  });

  it("gives the CLI's git the shell's settings: no hooks, no fsmonitor, no descent into a submodule", async () => {
      const resolved = await sandboxed(new FakeRepos()).resolve(shellRun());
      const env = resolved.request.env ?? {};
      const settings = Array.from({ length: Number(env.GIT_CONFIG_COUNT) }, (_, index) => `${env[`GIT_CONFIG_KEY_${index}`]}=${env[`GIT_CONFIG_VALUE_${index}`]}`);

      assert.ok(settings.includes("diff.ignoreSubmodules=all"));
      assert.ok(settings.includes("submodule.recurse=false"));
      assert.ok(settings.includes("core.hooksPath=/dev/null"));
    });

    it("does not open a branch that carries agent control files or submodules its base does not have, and gives the repo back", async () => {
      const repos = new FakeRepos();

      repos.changedControlFiles = [".claude/settings.json", "sub"];

      await assert.rejects(sandboxed(repos).resolve(shellRun()), /feature\/123-totals carries changes to agent control files or submodules that develop does not have \(\.claude\/settings\.json, sub\)/);
      assert.equal(repos.calls.some((call) => call.startsWith("run-repo")), false);
      assert.equal(repos.calls.at(-1), "release app");
    });

    it("takes the run's branch back when the run ends, with the commit it started at, before the repo is given back", async () => {
      const repos = new FakeRepos();
      const seen: unknown[] = [];
      const resolved = await sandboxed(repos, async (run) => { seen.push([run.runId, run.branch, run.base, run.worktree]); repos.calls.push("hand-over"); return { tip: "def456", commits: 2 }; }).resolve(shellRun());

      await resolved.release();

      assert.deepEqual(seen, [["run-1", "feature/123-totals", "abc123", worktree]]);
      assert.deepEqual(repos.calls.slice(-2), ["hand-over", "release app"]);
      assert.equal(repos.calls.some((call) => call.startsWith("restore ")), false);
    });

    it("marks a run that made no commit as done, and still gives the repo back when taking the branch fails", async () => {
      const quiet = new FakeRepos();
      const failing = new FakeRepos();

      await (await sandboxed(quiet, async () => null).resolve(shellRun())).release();
      await (await sandboxed(failing, async () => { throw new Error("bundle refused"); }).resolve(shellRun())).release();

      assert.ok(quiet.calls.includes("done app run-1"));
      assert.equal(failing.calls.includes("done app run-1"), false);
      assert.equal(failing.calls.at(-1), "release app");
    });

    it("gives the hand-over the run's git dir and object store, so a throwaway sandbox can make the bundle when the run's own is gone", async () => {
      const repos = new FakeRepos();
      const seen: unknown[] = [];

      await (await sandboxed(repos, async (run) => { seen.push([run.runRepo, run.objectsDir]); return null; }).resolve(shellRun())).release();

      assert.deepEqual(seen, [[repos.runRepo.runRepo, repos.runRepo.objectsDir]]);
    });

    it("settles the earlier runs of its branch before it makes its git dir, and carries on when that fails", async () => {
      const settled = new FakeRepos();
      const failing = new FakeRepos();
      const settle = (repos: FakeRepos, isFailing: boolean): WorkspaceOptions["settleEarlierRuns"] => async (repo, branch, runId) => {
        repos.calls.push(`settle ${repo.name} ${branch} ${runId}`);

        if (isFailing) {
          throw new Error("the sandbox service is down");
        }

        return [];
      };

      await sandboxed(settled, undefined, { current: null }, { settleEarlierRuns: settle(settled, false) }).resolve(shellRun());
      await sandboxed(failing, undefined, { current: null }, { settleEarlierRuns: settle(failing, true) }).resolve(shellRun());

      for (const repos of [settled, failing]) {
        const settleAt = repos.calls.findIndex((call) => call.startsWith("settle "));
        const openAt = repos.calls.findIndex((call) => call.startsWith("run-repo "));

        assert.equal(repos.calls[settleAt], "settle app feature/123-totals run-1");
        assert.ok(settleAt >= 0 && settleAt < openAt, "settled before the new git dir is made");
      }
    });

    it("settles nothing for a run that is not in a sandbox", async () => {
      const repos = new FakeRepos();

      await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), settleEarlierRuns: async () => { repos.calls.push("settle"); return []; } }, { current: null }, { current: null }).resolve(workspaceRequest(false));

      assert.equal(repos.calls.includes("settle"), false);
    });

    it("parks a run whose bundle the runner refused at once, and leaves one whose hand-over failed for another reason to be tried again", async () => {
      const refused = new FakeRepos();
      const unreachable = new FakeRepos();

      await (await sandboxed(refused, async () => { throw new RunImportRefusedError("the run's commits add .claude/settings.json"); }).resolve(shellRun())).release();
      await (await sandboxed(unreachable, async () => { throw new Error("The host has no sandbox service"); }).resolve(shellRun())).release();

      assert.ok(refused.calls.includes("park app run-1 the run's commits add .claude/settings.json"));
      assert.equal(unreachable.calls.some((call) => call.startsWith("park ")), false);
      assert.equal(refused.calls.at(-1), "release app");
      assert.equal(unreachable.calls.at(-1), "release app");
    });

    it("does not take the branch of a run whose processes could not be ended, keeps its git dir, and still gives the repo back", async () => {
      const failing = new FakeRepos();
      const handedOver: string[] = [];
      const host = (quiesce: () => Promise<void>): Partial<WorkspaceOptions> => ({ shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }), quiesce }) });
      const take: WorkspaceOptions["handOver"] = async (run) => { handedOver.push(run.runId); return null; };

      await (await sandboxed(failing, take, { current: null }, host(async () => { throw new Error("device busy"); })).resolve(shellRun())).release();

      assert.deepEqual(handedOver, []);
      assert.equal(failing.calls.some((call) => call.startsWith("done ")), false);
      assert.equal(failing.calls.at(-1), "release app");
    });

    it("takes the branch of a run whose processes were ended", async () => {
      const repos = new FakeRepos();
      const handedOver: string[] = [];
      const resolved = await sandboxed(repos, async (run) => { handedOver.push(run.runId); return null; }, { current: null }, { shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }), quiesce: async () => undefined }) }).resolve(shellRun());

      await resolved.release();

      assert.deepEqual(handedOver, ["run-1"]);
    });

    describe("the run's one hand-over commit (KI-023)", () => {
      const quietWith = (repos: FakeRepos): Partial<WorkspaceOptions> => ({
        shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }), quiesce: async () => undefined }),
        squash: async (path, request) => {
          repos.calls.push(`squash ${path} ${request.branch} ${request.since} ${request.message}`);

          return { kind: "nothing" };
        },
      });
      const runNaming = async (repos: FakeRepos, message: string | null, extra: Partial<WorkspaceOptions> = quietWith(repos), hasFinished = true): Promise<RunWorktreeSlot> => {
        const slot: RunWorktreeSlot = { current: null, ...(message ? { handOverCommit: message } : {}) };
        const resolved = await sandboxed(repos, async () => null, slot, extra).resolve(shellRun());

        await resolved.release(true, hasFinished);

        return slot;
      };

      it("folds the run's commits since the tip its git dir started from into the commit its writer named, once the branch is taken and before the repo is given back", async () => {
        const repos = new FakeRepos();
        const slot = await runNaming(repos, "#123 Add the totals");

        assert.deepEqual(repos.calls.slice(-3), ["done app run-1", `squash ${worktree} feature/123-totals ${repos.runRepo.base} #123 Add the totals`, "release app"]);
        assert.equal(slot.handOverCommit, undefined);
      });

      it("keeps a message a continued run's replayed writer call named before the worktree opened", async () => {
        const repos = new FakeRepos();
        const slot: RunWorktreeSlot = { current: null };
        const resolving = sandboxed(repos, async () => null, slot, quietWith(repos)).resolve(shellRun());

        slot.handOverCommit = "#123 Fix review comments RC-1";
        await (await resolving).release(true, true);

        assert.equal(repos.calls.some((call) => call.endsWith("#123 Fix review comments RC-1")), true);
      });

      it("does not fold the commits of a run that did not finish (stopped early, failed): they stay as checkpoints", async () => {
        const repos = new FakeRepos();

        await runNaming(repos, "#123 Add the totals", quietWith(repos), false);

        assert.equal(repos.calls.some((call) => call.startsWith("squash")), false);
      });

      it("leaves the commits of a run whose writer named no hand-over commit as they are", async () => {
        const repos = new FakeRepos();

        await runNaming(repos, null);

        assert.equal(repos.calls.some((call) => call.startsWith("squash")), false);
      });

      it("does not fold while an earlier run of the branch waits to be taken: its import needs the tip it started from", async () => {
        const repos = new FakeRepos();

        repos.pendingImports = [{ repo: "app", runId: "run-0", branch: "feature/123-totals", base: "abc", worktree, runRepo: "/r", objectsDir: "/o", checkout: "/c" }];
        await runNaming(repos, "#123 Add the totals");

        assert.equal(repos.calls.some((call) => call.startsWith("squash")), false);
        assert.equal(repos.calls.at(-1), "release app");
      });

      it("does not fold a branch that was not taken (the run's processes could not be ended)", async () => {
        const repos = new FakeRepos();
        const notQuiet = { ...quietWith(repos), shellHost: () => ({ run: async () => ({ exitCode: 0, output: "" }), quiesce: async () => { throw new Error("device busy"); } }) };

        await runNaming(repos, "#123 Add the totals", notQuiet);

        assert.equal(repos.calls.some((call) => call.startsWith("squash")), false);
      });

      it("folds a run on the shared clone from the branch's tip when the run started, after its foreign refs are put back", async () => {
        const repos = new FakeRepos();
        const slot: RunWorktreeSlot = { current: null, handOverCommit: "#123 Fix review comments RC-1" };
        const branchTip = async (path: string, branch: string) => (path === worktree && branch === "feature/123-totals" ? "start-tip" : null);
        const resolved = await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), ...quietWith(repos), branchTip }, slot, { current: null }).resolve(workspaceRequest(false));

        await resolved.release(true, true);

        assert.deepEqual(repos.calls.slice(-3), ["restore app run-1", `squash ${worktree} feature/123-totals start-tip #123 Fix review comments RC-1`, "release app"]);
      });

      it("does not fold a run on the shared clone whose start tip is not known", async () => {
        const repos = new FakeRepos();
        const slot: RunWorktreeSlot = { current: null, handOverCommit: "#123 Fix review comments RC-1" };
        const resolved = await new WorkspaceResolver(repos, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), ...quietWith(repos) }, slot, { current: null }).resolve(workspaceRequest(false));

        await resolved.release(true, true);

        assert.equal(repos.calls.some((call) => call.startsWith("squash")), false);
      });
    });

    it("leaves a run without the shell grant, or without a sandbox, on the shared clone", async () => {
      const noShell = new FakeRepos();
      const noSandbox = new FakeRepos();

      await sandboxed(noShell).resolve(workspaceRequest(false));
      await new WorkspaceResolver(noSandbox, new FakeGsd(), { worktreeRoot: ROOT, gsdCore: "D:/gsd-core", identities, sandboxPrep: new FakePrep(), sandboxAvailable: () => false }, { current: null }, { current: null }).resolve(shellRun());

      for (const repos of [noShell, noSandbox]) {
        assert.equal(repos.calls.some((call) => call.startsWith("run-repo")), false);
        assert.ok(repos.calls.some((call) => call.startsWith("record ")));
      }
    });
  });

  it("records the other branches' refs once the worktree is open, and puts them back before the repo is given back", async () => {
    const repos = new FakeRepos();
    const resolved = await resolver(repos, new FakeGsd()).resolve(workspaceRequest(false));

    await resolved.release();

    assert.deepEqual(repos.calls.filter((call) => /^(record|restore|release)/.test(call)), ["record app run-1 feature/123-totals", "restore app run-1", "release app"]);
  });

  it("calls a branch someone else's when another run holds its lease or a person holds its worktree, and the run's own lease not", async () => {
    const repos = new FakeRepos();
    const leases = new WorktreeLeases();
    const branchPath = (branch: string) => join(ROOT, "app", branch.replace(/[^\w.-]+/g, "-"));

    await leases.acquire({ path: branchPath("feature/other-run"), repo: "app", branch: "feature/other-run" }, "run-2");
    repos.held[branchPath("feature/held-by-a-person")] = "review";

    const resolved = await resolver(repos, new FakeGsd(), "D:/gsd-core", { current: null }, { current: null }, { leases }).resolve(workspaceRequest(false));

    await resolved.release();

    assert.equal(await repos.isHeld?.("feature/other-run"), true);
    assert.equal(await repos.isHeld?.("feature/held-by-a-person"), true);
    assert.equal(await repos.isHeld?.("feature/free"), false);
    assert.equal(await repos.isHeld?.("feature/123-totals"), false);
  });

  it("gives the repo back even when putting the refs back fails", async () => {
    const repos = new FakeRepos();

    repos.restoreForeignRefs = async () => { throw new Error("git failed"); };

    const resolved = await resolver(repos, new FakeGsd()).resolve(workspaceRequest(false));

    await resolved.release();

    assert.deepEqual(repos.calls.filter((call) => call.startsWith("release")), ["release app"]);
  });

  it("releases the repo once, when the caller releases the workspace", async () => {
    const repos = new FakeRepos();

    const resolved = await resolver(repos, new FakeGsd()).resolve(workspaceRequest(true));
    await resolved.release();

    assert.deepEqual(repos.calls.filter((call) => call.startsWith("release")), ["release app"]);
  });

  it("gives a workspace run the route its sandbox tools left for builds and tests, and a run without one none", async () => {
    const shellRoute = { run: async () => null };
    const routed = await resolver(new FakeRepos(), new FakeGsd(), "D:/gsd-core", { current: null }, { current: shellRoute }).resolve(workspaceRequest(true));
    const unrouted = await resolver(new FakeRepos(), new FakeGsd()).resolve(workspaceRequest(true));

    assert.equal(routed.request.shellRoute, shellRoute);
    assert.equal("shellRoute" in unrouted.request, false);
  });

  it("tells the sandbox tools the run's worktree and repo until the workspace is released", async () => {
    const slot: RunWorktreeSlot = { current: null };

    const resolved = await resolver(new FakeRepos(), new FakeGsd(), "D:/gsd-core", slot).resolve(workspaceRequest(true));

    assert.deepEqual(slot.current, { repo: "app", path: worktree });

    await resolved.release();

    assert.equal(slot.current, null);
  });

  it("leaves the worktree slot empty for a request without a workspace or a failed worktree", async () => {
    const slot: RunWorktreeSlot = { current: null };

    await resolver(new FakeRepos(), new FakeGsd(), "D:/gsd-core", slot).resolve(request());
    await assert.rejects(resolver(new FakeRepos(true), new FakeGsd(), "D:/gsd-core", slot).resolve(workspaceRequest(true)));

    assert.equal(slot.current, null);
  });

  it("brings a workspace that follows its remote branch up to the remote's tip after opening it, and leaves another as it is", async () => {
    const following = new FakeRepos();
    const alone = new FakeRepos();
    const onRemote = request({ workspace: { repo, branch: "feature/123-totals", baseBranch: "feature/123-totals", gsd: false, followsRemote: true } });

    await resolver(following, new FakeGsd()).resolve(onRemote);
    await resolver(alone, new FakeGsd()).resolve(workspaceRequest(false));

    assert.deepEqual(following.calls.slice(0, 3), ["acquire app", `open app feature/123-totals feature/123-totals ${worktree}`, `follow app feature/123-totals ${worktree}`]);
    assert.equal(alone.calls.some((call) => call.startsWith("follow")), false);
  });

  it("brings a planning branch up to its remote tip only while the branch is on the remote", async () => {
    const pushed = new FakeRepos();
    const local = new FakeRepos();
    const planning = request({ workspace: { repo, branch: "feature/123-totals", baseBranch: "main", gsd: false, followsPushedBranch: true } });

    pushed.remoteBranches = ["feature/123-totals"];
    await resolver(pushed, new FakeGsd()).resolve(planning);
    await resolver(local, new FakeGsd()).resolve(planning);

    assert.ok(pushed.calls.includes(`follow app feature/123-totals ${worktree}`));
    assert.ok(local.calls.includes("remote? app feature/123-totals"));
    assert.equal(local.calls.some((call) => call.startsWith("follow")), false);
  });

  it("starts nothing and gives the repo back when the branch can't follow its remote (it diverged)", async () => {
    const repos = new FakeRepos();
    const onRemote = request({ workspace: { repo, branch: "feature/123-totals", baseBranch: "feature/123-totals", gsd: false, followsRemote: true } });

    repos.followFails = "Branch feature/123-totals has commits that origin/feature/123-totals doesn't have";

    await assert.rejects(resolver(repos, new FakeGsd()).resolve(onRemote), /has commits that origin\/feature\/123-totals doesn't have/);

    assert.equal(repos.calls.at(-1), "release app");
    assert.equal(repos.calls.some((call) => call.startsWith("dirs") || call.startsWith("run-repo")), false);
  });

  it("releases the repo when the worktree can't be opened", async () => {
    const repos = new FakeRepos(true);

    await assert.rejects(resolver(repos, new FakeGsd()).resolve(workspaceRequest(true)), /fetch failed/);

    assert.equal(repos.calls.at(-1), "release app");
  });

  it("fails a GSD workspace on a runner without GSD, and releases the repo", async () => {
    const repos = new FakeRepos();

    await assert.rejects(resolver(repos, new FakeGsd(), null).resolve(workspaceRequest(true)), /GSD_CORE_DIR is not set/);

    assert.equal(repos.calls.at(-1), "release app");
  });
});

// A runtime that yields one event, or throws, and records the request it ran.
class FakeRuntime implements AgentRuntime {
  readonly provider = "anthropic";
  readonly reportsSubscriptionInRuns = true;
  readonly conversations = null;
  ran: AgentRequest | null = null;

  constructor(private readonly fail = false, private readonly ending: RunEndReason | null = null) {}

  async *run(request: AgentRequest): AsyncIterable<AgentEvent> {
    this.ran = request;

    if (this.fail) {
      throw new Error("run failed");
    }

    yield { type: "text", text: "done" } as unknown as AgentEvent;

    if (this.ending) {
      yield { type: "result", reason: this.ending } as unknown as AgentEvent;
    }
  }

  async subscriptionUsage() {
    return { provider: this.provider } as never;
  }
}

async function drain(events: AsyncIterable<AgentEvent>): Promise<number> {
  let count = 0;

  for await (const _event of events) {
    count++;
  }

  return count;
}

describe("WorkspaceResolver leases", () => {
  it("makes two runs on one branch take turns: the second opens its workspace when the first run's lease is freed", async () => {
    const leases = new WorktreeLeases();
    const first = await leasedResolver(leases).resolve(runOn("7", "feature/123-totals"));
    let secondOpened = false;

    const second = leasedResolver(leases).resolve(runOn("8", "feature/123-totals")).then(() => { secondOpened = true; });

    await new Promise((resolve) => setTimeout(resolve, 20));
    first.release();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(secondOpened, false, "the workspace being released at the end of its agent run does not free the branch");

    leases.release("7");
    await second;

    assert.equal(secondOpened, true);
    assert.equal(leases.holder(worktree), "8");
  });

  it("lets two runs on two branches open their workspaces at once", async () => {
    const leases = new WorktreeLeases();

    await leasedResolver(leases).resolve(runOn("7", "feature/123-totals"));
    await leasedResolver(leases).resolve(runOn("8", "feature/456-tax"));

    assert.equal(leases.holder(worktree), "7");
    assert.equal(leases.holder(join(ROOT, "app", "feature-456-tax")), "8");
  });

  it("refuses a stopped run that finds its branch held by another run, naming the holder", async () => {
    const leases = new WorktreeLeases();
    const stop = new AbortController();

    await leasedResolver(leases).resolve(runOn("7", "feature/123-totals"));
    stop.abort();

    await assert.rejects(leasedResolver(leases, stop.signal).resolve(runOn("8", "feature/123-totals")), /stopped while waiting for branch feature\/123-totals of app, in use by run 7/);
  });

  it("keeps the same run's lease when its workspace opens again, and takes no lease without leasing", async () => {
    const leases = new WorktreeLeases();

    await leasedResolver(leases).resolve(runOn("7", "feature/123-totals"));
    await leasedResolver(leases).resolve(runOn("7", "feature/123-totals"));
    await resolver(new FakeRepos(), new FakeGsd()).resolve(runOn("9", "feature/789-other"));

    assert.equal(leases.holder(worktree), "7");
    assert.equal(leases.holder(join(ROOT, "app", "feature-789-other")), null);
  });
});

describe("WorkspaceRuntime", () => {
  it("runs the resolved request and releases the repo when the run ends", async () => {
    const repos = new FakeRepos();
    const inner = new FakeRuntime();

    const count = await drain(new WorkspaceRuntime(inner, resolver(repos, new FakeGsd())).run(workspaceRequest(true)));

    assert.equal(count, 1);
    assert.equal(inner.ran?.cwd, worktree);
    assert.equal(repos.calls.at(-1), "release app");
  });

  it("releases the repo when the run fails", async () => {
    const repos = new FakeRepos();

    await assert.rejects(drain(new WorkspaceRuntime(new FakeRuntime(true), resolver(repos, new FakeGsd())).run(workspaceRequest(true))), /run failed/);

    assert.equal(repos.calls.at(-1), "release app");
  });

  it("tells the workspace the run finished only when its last result is a success (KI-023: a stopped run's commits are not folded)", async () => {
    const endings: (boolean | undefined)[] = [];
    const recording = { resolve: async (request: AgentRequest) => ({ request, release: (_isQuiet?: boolean, hasFinished?: boolean) => { endings.push(hasFinished); } }) } as unknown as WorkspaceResolver;

    for (const ending of ["success", "max-turns", "aborted", null] as (RunEndReason | null)[]) {
      await drain(new WorkspaceRuntime(new FakeRuntime(false, ending), recording).run(workspaceRequest(true)));
    }

    assert.deepEqual(endings, [true, false, false, false]);
  });
});
