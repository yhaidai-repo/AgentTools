import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { CommandResult, SandboxClient } from "@powerloom/sandbox";
import type { DataAccessLog } from "../DataAccessLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import type { RepoAccess } from "../models/RepoAccess";
import type { RunBuildLog } from "./models/RunBuildLog";
import type { RunShellRouteSlot } from "./models/RunShellRouteSlot";
import type { RunWorktree } from "./models/RunWorktree";
import { RunSandboxHandle } from "./RunSandboxHandle";
import { SANDBOX_INTEGRATION, createSandboxTools } from "./sandboxTools";

// The builds of a run whose worktree is mounted into its sandbox: they run in the worktree as it is, with no copy and no sync.
const WORKTREE = "/repo-cache/.worktrees/team/shop/feature-1";
const worktree: RunWorktree = { repo: "shop", path: WORKTREE, runRepo: "/repo-cache/.runs/team/shop/run-9", objectsDir: "/repo-cache/team/shop/.git/objects" };
const context = { vault: "work-projects", agentId: "implementation", runId: 9, owner: "powerloom-run-9", taskId: "AT-1-002", pbiId: 1 };
const info = { id: "box1", owner: "powerloom-run-9", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const repos: RepoAccess = { isOn: true, repos: [{ name: "shop", remoteUrl: "", defaultBranch: "main" }], commits: { shop: "0123456789abcdef" }, tools: [] };
const agent = { capabilities: { integrations: { [SANDBOX_INTEGRATION]: true } }, limits: { maxTurns: 40, timeoutMinutes: 60 } } as unknown as AgentDefinition;
const passed: CommandResult = { exitCode: 0, output: "Passed!  - Failed: 0, Passed: 12", truncated: false, timedOut: false, durationMs: 41_000, outputFile: "/workspace/.out/1.log" };

// The repo cache's checkout, which a restore sends from.
const cacheRoot = mkdtempSync(join(tmpdir(), "route-live-cache-"));

mkdirSync(join(cacheRoot, "shop"));
writeFileSync(join(cacheRoot, "shop", "Shop.sln"), "");

function setup(calls: string[]) {
  const client: Partial<SandboxClient> = {
    open: async (request) => { calls.push(`open ${request.worktree?.path ?? "no worktree"}`); return { ok: true, value: info }; },
    uploadRepo: async (_id, name) => { calls.push(`upload ${name}`); return { ok: true, value: { path: `/workspace/${name}`, files: 1 } }; },
    restore: async (_id, repo, _target, tar) => { calls.push(`restore ${repo}`); await tar.cancel(); return { ok: true, value: { ok: true, steps: [], skipped: [], packagesPath: "/packages" } }; },
    run: async (_id, request) => { calls.push(`run ${request.cwd} ${request.command}`); return { ok: true, value: passed }; },
  };
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const sandbox = { client: client as SandboxClient, url: "http://sandbox:3300", feeds: [], packageHosts: [], image: "", packageCache: "work-projects", buildCommands: [] };
  const slot: RunShellRouteSlot = { current: null };
  const builds: RunBuildLog = { runs: [], restores: [] };
  const runWorktree = { current: worktree };
  const runSandbox = new RunSandboxHandle(sandbox, runWorktree);
  const deps = { outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } }, sandbox, repoCache: { root: cacheRoot }, runWorktree, runShellRoute: slot, runBuildLog: builds, runSandbox } as unknown as AgentDeps;
  const tools = createSandboxTools(deps, agent, context, repos);

  return { route: slot.current!, tools, entries, builds, runSandbox };
}

describe("SandboxShellRoute with the worktree mounted", () => {
  it("opens the sandbox with the worktree, restores once, and runs the build where the shell is, with nothing copied or synced", async () => {
    const calls: string[] = [];
    const { route, entries, builds } = setup(calls);

    const first = await route.run("dotnet build", `${WORKTREE}/src/Api`, null);
    const second = await route.run(`dotnet test ${WORKTREE}/Shop.sln`, WORKTREE, 120_000);

    assert.deepEqual(calls, [
      `open ${WORKTREE}`,
      "restore shop",
      `run ${WORKTREE}/src/Api set -o pipefail; dotnet build`,
      `run ${WORKTREE} set -o pipefail; dotnet test ${WORKTREE}/Shop.sln`,
    ]);
    assert.equal(first?.exitCode, 0);
    assert.match(first?.output ?? "", new RegExp(`^\\[Ran in the run's sandbox, in ${WORKTREE}/src/Api of your worktree \\(mounted as it is\\): exit code 0 in 41\\.0 s`));
    assert.match(second?.output ?? "", /Passed!  - Failed: 0, Passed: 12/);
    assert.deepEqual(entries.map((entry) => entry.tool), ["sandbox_open", "sandbox_restore", "run_command", "run_command"]);
    assert.equal(builds.runs.length, 2);
  });

  it("starts a build from a folder outside the worktree in the worktree's root", async () => {
    const calls: string[] = [];
    const { route } = setup(calls);

    await route.run("npm test", "/tmp/elsewhere", null);

    assert.equal(calls.at(-1), `run ${WORKTREE} set -o pipefail; npm test`);
  });

  it("shares the one sandbox with the sandbox tools: the worktree's repo is already in it, and sandbox_sync has nothing to do", async () => {
    const calls: string[] = [];
    const { tools, runSandbox } = setup(calls);
    const open = tools.find((tool) => tool.name === "sandbox_open")!;
    const sync = tools.find((tool) => tool.name === "sandbox_sync")!;

    const opened = await open.handler({}, {} as never);
    const synced = await sync.handler({}, {} as never);

    assert.equal(runSandbox.state.info?.id, "box1");
    assert.deepEqual(runSandbox.state.repos, ["shop"]);
    assert.match(String((opened as { text: string }).text), new RegExp(`- ${WORKTREE} \\(your worktree, mounted live`));
    assert.match(String((synced as { text: string }).text), /mounted in the sandbox as it is.*nothing to sync/);
    assert.deepEqual(calls.filter((call) => call.startsWith("upload")), []);
  });

  it("forgets the sandbox when the agent closes it, and mounts the worktree again in the next one", async () => {
    const calls: string[] = [];
    const { tools, runSandbox } = setup(calls);
    const open = tools.find((tool) => tool.name === "sandbox_open")!;

    await open.handler({}, {} as never);
    runSandbox.forget();
    await open.handler({}, {} as never);

    assert.deepEqual(calls.filter((call) => call.startsWith("open")), [`open ${WORKTREE}`, `open ${WORKTREE}`]);
  });
});
