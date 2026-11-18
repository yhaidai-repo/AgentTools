import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { CommandResult, SandboxClient } from "@powerloom/sandbox";
import type { DataAccessLog } from "../DataAccessLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { RepoAccess } from "../models/RepoAccess";
import type { RepoSetups } from "./models/RepoSetups";
import type { RunShellRouteSlot } from "./models/RunShellRouteSlot";
import { SANDBOX_INTEGRATION, createSandboxTools } from "./sandboxTools";

// KI-020: a repo whose solutions reference sibling repos (PVS.Internal's `..\PVS.Shared\x.csproj`) is built from a copy with the siblings beside it,
// and restored with them beside it, even where its worktree is mounted.
const context = { vault: "work", agentId: "implementation", runId: 9, owner: "powerloom-run-9", taskId: "AT-1-002", pbiId: 1 };
const info = { id: "box1", owner: "powerloom-run-9", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const agent = { capabilities: { integrations: { [SANDBOX_INTEGRATION]: true } }, limits: { maxTurns: 40, timeoutMinutes: 60 } } as unknown as AgentDefinition;
const passed: CommandResult = { exitCode: 0, output: "Build succeeded.", truncated: false, timedOut: false, durationMs: 1_000, outputFile: "/workspace/.out/1.log" };
const restored = { ok: true, steps: [{ label: "dotnet restore", exitCode: 0, durationMs: 1_000, output: "" }], skipped: [], packagesPath: "/packages" };

const cacheRoot = mkdtempSync(join(tmpdir(), "siblings-cache-"));
const worktreeRoot = mkdtempSync(join(tmpdir(), "siblings-worktree-"));

for (const [folder, file] of [["PVS.Internal", "PVS.Internal.sln"], ["PVS.Shared", "Shared.cs"]]) {
  mkdirSync(join(cacheRoot, folder, ".git"), { recursive: true });
  writeFileSync(join(cacheRoot, folder, file), "");
  writeFileSync(join(cacheRoot, folder, ".git", "config"), "secret");
}

const catalogue = [
  { id: "1", name: "PVS.Internal", remoteUrl: "", defaultBranch: "main", excluded: false },
  { id: "2", name: "PVS.Shared", remoteUrl: "", defaultBranch: "main", excluded: false },
];
const setups: RepoSetups = {
  "pvs.internal": { restore: null, siblings: ["PVS.Shared"], areas: [{ name: "Signals", folder: "Signals", restore: "Signals/PVS.Signals.sln", build: null, test: null }], checks: [] },
};

function fakeDb(rows: typeof catalogue) {
  return { select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve(rows), { orderBy: async () => rows }) }) }) };
}

function listing(tar: Buffer): string[] {
  return spawnSync("tar", ["-t"], { input: tar }).stdout.toString("utf8").split("\n").filter(Boolean).sort();
}

async function bytesOf(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

function setup(options: { rows?: typeof catalogue; isMounted?: boolean } = {}) {
  const calls: string[] = [];
  const restores: { target: string; siblings: string[]; packages: number; tar: Buffer }[] = [];
  const client: Partial<SandboxClient> = {
    open: async (request) => { calls.push(`open mounted=${request.worktree !== undefined}`); return { ok: true, value: info }; },
    uploadRepo: async (_id, name, tar, message) => { calls.push(`upload ${name} ${message}`); await tar.cancel(); return { ok: true, value: { path: `/workspace/${name}`, files: 2 } }; },
    restore: async (_id, _repo, target, tar, _credentials, _hosts, additions = [], siblings = []) => { restores.push({ target, siblings, packages: additions.length, tar: await bytesOf(tar) }); return { ok: true, value: restored }; },
    run: async (_id, request) => { calls.push(`run ${request.cwd} ${request.command}`); return { ok: true, value: passed }; },
  };
  const held: string[][] = [];
  const log = { record: async () => undefined } as unknown as DataAccessLog;
  const slot: RunShellRouteSlot = { current: null };
  const runWorktree = { current: { repo: "PVS.Internal", path: worktreeRoot, ...(options.isMounted === false ? {} : { runRepo: join(cacheRoot, ".runs", "r"), objectsDir: join(cacheRoot, "PVS.Internal", ".git", "objects") }) } };
  const sandbox = { client: client as SandboxClient, url: "", feeds: [], packageHosts: [], image: "", packageCache: "work", buildCommands: ["dotnet build PVS.Internal.sln"], repoSetups: setups };
  const repoCache = { root: cacheRoot, acquire: async (refs: { name: string }[]) => { held.push(refs.map((ref) => ref.name)); return Object.fromEntries(refs.map((ref) => [ref.name, "feedbeef0123"])); } };
  const deps = { db: fakeDb(options.rows ?? catalogue), outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } }, sandbox, repoCache, runWorktree, runShellRoute: slot, runBuildLog: { runs: [], restores: [] } } as unknown as AgentDeps;
  const repos: RepoAccess = { isOn: true, repos: [{ name: "PVS.Internal", remoteUrl: "", defaultBranch: "main" }], commits: { "PVS.Internal": "0123456789abcdef" }, tools: [] };
  const tools = createSandboxTools(deps, agent, context, repos);

  return { calls, restores, held, repos, slot, tool: (name: string) => tools.find((tool) => tool.name === name)! };
}

describe("a repo with sibling repos in its setup (KI-020)", () => {
  it("copies the repo from its mounted worktree and the sibling beside it, holds the sibling in the repo cache for the run, and says where to build", async () => {
    const { calls, held, repos, tool } = setup();

    const opened = await tool("sandbox_open").handler({});

    assert.deepEqual(calls, ["open mounted=true", "upload PVS.Internal your worktree", "upload PVS.Shared sibling of PVS.Internal"]);
    assert.deepEqual(held, [["PVS.Shared"]]);
    assert.deepEqual(repos.repos.map((repo) => repo.name), ["PVS.Internal", "PVS.Shared"]);
    assert.equal(repos.commits["PVS.Shared"], "feedbeef0123");
    assert.match(opened.text, /PVS\.Internal references sibling repos next to it \(PVS\.Shared\): build it from its copy \/workspace\/PVS\.Internal, beside them/);
  });

  it("copies nothing twice when sandbox_open is called again", async () => {
    const { calls, tool } = setup();

    await tool("sandbox_open").handler({});
    await tool("sandbox_open").handler({});

    assert.equal(calls.filter((call) => call.startsWith("upload")).length, 2);
  });

  it("builds on a copy of the mounted worktree, not in the mount, and syncs it again before the next build", async () => {
    const { calls, slot } = setup();

    await slot.current!.run("dotnet build PVS.Internal.sln", worktreeRoot, null);
    await slot.current!.run("dotnet build PVS.Internal.sln", worktreeRoot, null);

    assert.deepEqual(calls, [
      "open mounted=true",
      "upload PVS.Internal your worktree",
      "upload PVS.Shared sibling of PVS.Internal",
      "run /workspace/PVS.Internal set -o pipefail; dotnet build PVS.Internal.sln",
      "upload PVS.Internal synced from your worktree",
      "run /workspace/PVS.Internal set -o pipefail; dotnet build PVS.Internal.sln",
    ]);
  });

  it("restores the area's solution (the repo's setup names no root one, so it alone) with the sibling beside the repo in one tar", async () => {
    const { restores, tool } = setup();

    await tool("sandbox_open").handler({});

    const result = await tool("sandbox_restore").handler({ repo: "PVS.Internal" });

    assert.equal(result.isError, false);
    assert.deepEqual(restores.map((restore) => [restore.target, restore.siblings]), [["Signals/PVS.Signals.sln", ["PVS.Shared"]]]);
    assert.deepEqual(listing(restores[0].tar), ["PVS.Internal/", "PVS.Internal/PVS.Internal.sln", "PVS.Shared/", "PVS.Shared/Shared.cs"].filter((entry) => !entry.endsWith("/")));
  });

  it("restores each configured target in turn, the agent's packages in the first only, and one named target alone", async () => {
    const { restores, tool } = setup();

    setups["pvs.internal"].restore = "PVS.Internal.sln";
    await tool("sandbox_open").handler({});
    await tool("sandbox_restore").handler({ repo: "PVS.Internal", packages: [{ project: "a.csproj", id: "Polly" }] });
    await tool("sandbox_restore").handler({ repo: "PVS.Internal", target: "Patients/App.sln" });
    setups["pvs.internal"].restore = null;

    assert.deepEqual(restores.map((restore) => [restore.target, restore.packages]), [["PVS.Internal.sln", 1], ["Signals/PVS.Signals.sln", 0], ["Patients/App.sln", 0]]);
  });

  it("refuses to open when a sibling is not an enabled repo of the catalogue, copying nothing of it", async () => {
    const { calls, tool } = setup({ rows: [catalogue[0]] });

    const opened = await tool("sandbox_open").handler({});

    assert.equal(opened.isError, true);
    assert.match(opened.text, /sibling repos PVS\.Shared are not enabled repos of the vault's catalogue/);
    assert.deepEqual(calls.filter((call) => call.startsWith("upload PVS.Shared")), []);
  });

  it("sandbox_sync recopies a mounted worktree whose repo has siblings, where it otherwise has nothing to do", async () => {
    const { calls, tool } = setup();

    await tool("sandbox_open").handler({});

    const synced = await tool("sandbox_sync").handler({});

    assert.match(synced.text, /^Synced 2 files into \/workspace\/PVS\.Internal/);
    assert.equal(calls.at(-1), "upload PVS.Internal synced from your worktree");
  });
});
