import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { codexTools, ensureControlFolders, lockControlFiles, prepareSandboxOwnership, worktreeTools, type AgentRequest } from "@agenttools/runtime";
import { RunSandboxHandle, createSandboxFiles, createSandboxShell, type RunWorktreeSlot } from "@powerloom/agents";
import { SandboxClient } from "@powerloom/sandbox";
import { SandboxRegistry } from "../../sandbox/src/docker/SandboxRegistry";
import { sendProblem } from "../../sandbox/src/http/httpIo";
import { SandboxRoutes } from "../../sandbox/src/http/SandboxRoutes";
import type { SandboxConfig } from "../../sandbox/src/models/SandboxConfig";
import type { MongoLocalRoutes } from "../../sandbox/src/mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../../sandbox/src/sqllocal/SqlLocalRoutes";
import { OBJECTS_DIR, RUN_REPO, WORKTREE, WorktreeVolume } from "../../sandbox/src/testing/WorktreeVolume";
import { GsdWorktreePreparer } from "./GsdWorktreePreparer";
import { McpTools } from "./testing/McpTools";

// GSD on Codex in the run's sandbox (item AE, stage 3, C3), with no paid model: the real GSD install (GSD_CORE_DIR), put into a worktree of a throwaway
// volume by the runner's own preparer and locked the way the runner locks it, mounted into a real sandbox container; the tools of a Codex run's MCP server,
// called over real MCP, run GSD's tool there. `node .codex/gsd-core/bin/gsd-tools.cjs planning inspect` and the `$HOME/.codex/gsd-core` path reach the same
// read-only install, a `.planning` write works, the agent cannot change the install, and a push is refused. Linux and root only (the runner's code makes
// the worktree in the volume, which this container has at /repo-cache), opt-in: SANDBOX_DOCKER_IT=1.
const isRoot = process.platform === "linux" && process.getuid?.() === 0;
const gsdCore = process.env.GSD_CORE_DIR;
const SKIP = process.env.SANDBOX_DOCKER_IT !== "1" ? "opt-in: SANDBOX_DOCKER_IT=1" : !isRoot ? "Linux and root only" : gsdCore ? false : "GSD_CORE_DIR is not set: no pinned GSD install";
const OWNER_PREFIX = "wtit-";
const RUN_ID = "4444";
const docker = new Docker();
const volume = new WorktreeVolume(docker);

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 120_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null, worktreeVolume: volume.name, worktreeRoot: "/repo-cache" } as SandboxConfig;
}

describe("GSD on Codex in the run's sandbox (real Docker, real GSD install)", { skip: SKIP, timeout: 600_000 }, () => {
  const slot: RunWorktreeSlot = { current: null };
  let registry: SandboxRegistry;
  let server: Server;
  let handle: RunSandboxHandle;
  let guarded: McpTools;
  let open: McpTools;

  const bash = (tools: McpTools, command: string) => tools.call("Bash", { command });

  before(async () => {
    await volume.create(true, true);

    // What the runner does to the worktree before a GSD run: the install (both runtimes), the control folders, the sandbox user's ownership, the lock.
    await new GsdWorktreePreparer().prepare({ worktree: WORKTREE, gsdCore: gsdCore!, identity: { name: "Ada", email: "ada@example.test" }, runtime: "codex", seed: { config: { mode: "yolo" }, files: [{ path: "PBI.md", content: "# PBI\n" }] } });
    await ensureControlFolders(WORKTREE);
    await prepareSandboxOwnership(WORKTREE);
    await lockControlFiles(WORKTREE);

    registry = new SandboxRegistry(docker, config());
    server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    const client = new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");

    slot.current = { repo: "app", path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS_DIR };
    slot.last = slot.current;
    handle = new RunSandboxHandle({ client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] }, slot);

    const run = { runId: RUN_ID, limits: { timeoutMs: 600_000 }, env: { GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada", GIT_COMMITTER_EMAIL: "ada@example.test", GSD_RUNTIME: "codex" } };
    const shellHost = createSandboxShell(handle, run);
    const fileHost = createSandboxFiles(handle, run);
    const request: AgentRequest = { runId: RUN_ID, model: { provider: "openai-codex", model: "gpt-test", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 10, timeoutMs: 600_000 }, capabilities: { readCode: true, editCode: true, shell: true }, cwd: WORKTREE, shellHost, fileHost };

    guarded = await McpTools.serve(codexTools(request, new AbortController().signal));
    open = await McpTools.serve(worktreeTools({ cwd: WORKTREE, read: true, edit: true, shell: true, policy: () => ({ allow: true }), signal: new AbortController().signal, files: fileHost, host: shellHost, route: null }));

    const opened = await handle.ensureOpen();

    assert.ok(opened.ok, opened.ok ? "" : opened.message);
  });

  after(async () => {
    await Promise.allSettled([guarded?.close(), open?.close()]);
    await registry?.removeWhere(() => true);
    server?.closeAllConnections();
    server?.close();
    await volume.remove();
    setTimeout(() => process.exit(process.exitCode ?? 0), 3_000).unref();
  });

  it("runs `node .codex/gsd-core/bin/gsd-tools.cjs planning inspect` through the production guards, in the sandbox, and prints the planning folder", async () => {
    const output = await bash(guarded, "node .codex/gsd-core/bin/gsd-tools.cjs planning inspect");
    const inspected = JSON.parse(output) as { schema_version: number; generated_from: { cwd: string; planning_root: string } };

    assert.equal(inspected.schema_version, 1);
    assert.deepEqual(inspected.generated_from, { cwd: WORKTREE, planning_root: `${WORKTREE}/.planning` }, "GSD found the worktree's own .planning, not another checkout's");
  });

  it("reaches the same install by the $HOME/.codex/gsd-core path, which every exec links to the worktree's read-only copy", async () => {
    const relative = await bash(guarded, "node .codex/gsd-core/bin/gsd-tools.cjs planning inspect");
    const fromHome = await bash(open, 'node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs" planning inspect');
    const link = await bash(open, "ls -ld $HOME/.codex/gsd-core $HOME/.claude/gsd-core");

    assert.equal(fromHome, relative);
    assert.match(link, new RegExp(`\\.codex/gsd-core -> ${WORKTREE}/\\.codex/gsd-core`));
    assert.match(link, new RegExp(`\\.claude/gsd-core -> ${WORKTREE}/\\.claude/gsd-core`));
  });

  it("writes into .planning with the file tools and sees it in the next command", async () => {
    assert.match(await open.call("Write", { file_path: ".planning/PLAN.md", content: "# Plan\n" }), /Wrote .*\.planning\/PLAN\.md \(7 bytes\)/);
    assert.equal((await bash(guarded, "cat .planning/PLAN.md")).trim(), "# Plan");
    assert.match(await open.call("Edit", { file_path: ".planning/PLAN.md", old_string: "Plan", new_string: "Plan v2" }), /Edited .*PLAN\.md: 1 replacement/);
    assert.match(await open.call("Read", { file_path: ".planning/PLAN.md" }), /1\t# Plan v2/);
  });

  it("commits in the sandbox with the run's identity and cannot change the install or the control folders", async () => {
    await open.call("Write", { file_path: "src/code.ts", content: "export const x = 1;\n" });

    const committed = await bash(guarded, "git add src/code.ts && git commit -q -m 'add code' && git log -1 --format='%an <%ae> %s'");
    const planted = await open.call("Write", { file_path: ".codex/gsd-core/bin/gsd-tools.cjs", content: "console.log('planted')" });
    const viaShell = await bash(open, "echo planted >> .codex/gsd-core/bin/gsd-tools.cjs; echo planted > .codex/hooks.json; echo $?");

    assert.match(committed, /Ada <ada@example\.test> add code/);
    assert.match(planted, /^Could not write /);
    assert.match(viaShell, /Read-only file system/);
    assert.match(await bash(open, "node .codex/gsd-core/bin/gsd-tools.cjs --help 2>&1 | head -c 200"), /./);
    assert.equal((await bash(open, "grep -c planted .codex/gsd-core/bin/gsd-tools.cjs || true")).trim(), "0");
  });

  it("refuses a push, and without the guards a push finds no network and no credentials", async () => {
    assert.match(await bash(guarded, "git push origin main"), /git push is not allowed/);

    const pushed = await bash(open, "git push origin main 2>&1; echo exit=$?");

    assert.doesNotMatch(pushed, /exit=0/);
  });
});
