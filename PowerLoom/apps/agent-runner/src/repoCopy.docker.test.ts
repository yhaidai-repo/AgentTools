import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { SANDBOX_INTEGRATION, createSandboxTools, type AgentDeps } from "@powerloom/agents";
import { SandboxClient } from "@powerloom/sandbox";
import { SandboxRegistry } from "../../sandbox/src/docker/SandboxRegistry";
import { sendProblem } from "../../sandbox/src/http/httpIo";
import { SandboxRoutes } from "../../sandbox/src/http/SandboxRoutes";
import type { SandboxConfig } from "../../sandbox/src/models/SandboxConfig";
import type { MongoLocalRoutes } from "../../sandbox/src/mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../../sandbox/src/sqllocal/SqlLocalRoutes";

// What sandbox_open copies of a repo, end to end on real Docker (opt-in: SANDBOX_DOCKER_IT=1): the initialised submodule of the cached clone lands in its folder
// (the run's worktree has it empty) with its files and no git of its own, an uninitialised one is named as empty, the worktree's .planning and .claude arrive without
// the files that hold a secret, and .git and node_modules do not. The cache is a throwaway folder; nothing is fetched from anywhere.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const GIT = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgSign=false", "-c", "protocol.file.allow=always"];

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 60_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null } as SandboxConfig;
}

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", [...GIT, ...args], { cwd });
}

function commitFile(repo: string, file: string, text: string): void {
  mkdirSync(join(repo, file, ".."), { recursive: true });
  writeFileSync(join(repo, file), text);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", file);
}

describe("sandbox_open's copy of a repo with a submodule and a worktree (real Docker)", { skip: !enabled }, () => {
  const root = mkdtempSync(join(tmpdir(), "wtit-repo-copy-"));
  let registry: SandboxRegistry;
  let server: Server;
  let tools: ToolDefinition<any>[];

  const call = async (name: string, input: Record<string, unknown>) => (await tools.find((entry) => entry.name === name)!.handler(input as never)) as { text: string; isError?: boolean };

  before(async () => {
    const shared = join(root, "shared-origin");
    const clone = join(root, "cache", "orders-api");
    const worktree = join(root, "worktree");

    mkdirSync(shared, { recursive: true });
    git(shared, "init", "-q");
    commitFile(shared, "Shared.cs", "class Shared {}");
    mkdirSync(clone, { recursive: true });
    git(clone, "init", "-q");
    commitFile(clone, "src/App.cs", "class App {}");
    git(clone, "submodule", "add", "-q", shared, "libs/shared");
    git(clone, "submodule", "add", "-q", shared, "libs/other");
    git(clone, "commit", "-q", "-m", "submodules");
    git(clone, "submodule", "deinit", "-q", "-f", "libs/other");

    mkdirSync(join(worktree, "libs/shared"), { recursive: true });
    mkdirSync(join(worktree, "src"), { recursive: true });
    mkdirSync(join(worktree, ".planning"), { recursive: true });
    mkdirSync(join(worktree, ".claude/gsd-core"), { recursive: true });
    mkdirSync(join(worktree, "node_modules/x"), { recursive: true });
    writeFileSync(join(worktree, "src/App.cs"), "class App { /* changed */ }");
    writeFileSync(join(worktree, ".git"), "gitdir: /nowhere");
    writeFileSync(join(worktree, "node_modules/x/i.js"), "");
    writeFileSync(join(worktree, ".planning/STATE.md"), "state");
    writeFileSync(join(worktree, ".planning/notes.md"), "feed Password=Hunter2Hunter2");
    writeFileSync(join(worktree, ".claude/gsd-core/tool.cjs"), "module.exports = 1;");
    writeFileSync(join(worktree, ".claude/settings.local.json"), "{}");

    registry = new SandboxRegistry(docker, config());
    server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    const client = new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");
    const log = { record: async () => undefined };
    const deps = {
      outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } },
      sandbox: { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "wtit", buildCommands: [] },
      repoCache: { root: join(root, "cache") },
      runWorktree: { current: { repo: "orders-api", path: worktree } },
    } as unknown as AgentDeps;
    const agent = { capabilities: { integrations: { [SANDBOX_INTEGRATION]: true } }, limits: { maxTurns: 10, timeoutMinutes: 5 } } as unknown as AgentDefinition;
    const context = { vault: "demo", agentId: "implementation", runId: 9101, owner: `${OWNER_PREFIX}repo-copy-${process.pid}`, taskId: "AT-9-101", pbiId: null };

    tools = createSandboxTools(deps, agent, context, { isOn: true, repos: [{ name: "orders-api" }], commits: { "orders-api": "abc" }, tools: [] } as never);
  });

  after(async () => {
    await registry?.removeWhere(() => true);
    server?.closeAllConnections();
    server?.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("copies the worktree's files and the submodule's, tells what stayed empty", async () => {
    const opened = await call("sandbox_open", {});
    const files = await call("run_command", { command: "cd /workspace/orders-api && find . -type f -not -path './.git/*' | sort" });
    const app = await call("run_command", { command: "cat /workspace/orders-api/src/App.cs" });

    assert.equal(opened.isError, undefined, opened.text);
    assert.match(opened.text, /orders-api\/libs\/shared: submodule copied from the repo cache at commit [0-9a-f]{12}/);
    assert.match(opened.text, /orders-api\/libs\/other: submodule left empty \(not initialised in the repo cache/);
    assert.match(files.text, /\.\/libs\/shared\/Shared\.cs/);
    assert.match(files.text, /\.\/\.planning\/STATE\.md/);
    assert.match(files.text, /\.\/\.claude\/gsd-core\/tool\.cjs/);
    assert.match(app.text, /changed/);
  });

  it("leaves out the secret files, node_modules and every git file of the submodule", async () => {
    const files = await call("run_command", { command: "cd /workspace/orders-api && find . -type f -not -path './.git/*' | sort" });
    const submoduleGit = await call("run_command", { command: "cd /workspace/orders-api && find libs -name '.git*' | wc -l; ls libs/other 2>/dev/null | wc -l" });

    assert.doesNotMatch(files.text, /notes\.md|settings\.local\.json|node_modules/);
    assert.match(submoduleGit.text, /\n0\n0\n?$/);
  });

  it("runs the copy's own git: the submodule folder is plain files in one synthetic commit", async () => {
    const status = await call("run_command", { command: "cd /workspace/orders-api && git status --short | wc -l && git ls-files libs/shared && git log --oneline | wc -l" });

    assert.match(status.text, /^[\s\S]*0\nlibs\/shared\/Shared\.cs\n1\n?$/);
  });
});
