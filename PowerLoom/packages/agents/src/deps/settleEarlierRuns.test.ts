import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RepoCache, RepoRef, RunRepoRecord } from "@agenttools/runtime";
import type { CommandResult, SandboxClient } from "@powerloom/sandbox";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import type { LeftoverRunCache } from "./models/LeftoverRunCache";
import { settleEarlierRuns } from "./settleEarlierRuns";

const REPO: RepoRef = { name: "shop", remoteUrl: "https://example.test/shop", defaultBranch: "main" };
const BASE = "a".repeat(40);
const info = { id: "box1", owner: "o", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "i", toolchains: "" };
const answer = (output: string): CommandResult => ({ exitCode: 0, output, truncated: false, timedOut: false, durationMs: 1, outputFile: "/workspace/.out/1.log" });

function recordOf(fields: Partial<RunRepoRecord>): RunRepoRecord {
  return { repo: "shop", runId: "run-1", branch: "feature-1", base: BASE, worktree: "/c/.worktrees/v/shop/feature-1", runRepo: "/c/.runs/v/shop/run-1", objectsDir: "/c/v/shop/.git/objects", checkout: "/c/v/shop", ...fields };
}

function access(output: string): SandboxAccess {
  const client = {
    list: async () => ({ ok: true, value: [] }),
    open: async () => ({ ok: true, value: info }),
    run: async () => ({ ok: true, value: answer(output) }),
    downloadFile: async () => ({ ok: true, value: { bytes: 1 } }),
    remove: async () => ({ ok: true, value: undefined }),
  } as unknown as SandboxClient;

  return { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
}

function cacheOf(records: RunRepoRecord[], calls: string[]): LeftoverRunCache & Pick<RepoCache, "runRepoRecords"> {
  return {
    runRepoRecords: async () => records,
    importRunBranch: async (_repo: RepoRef, runId: string) => { calls.push(`import ${runId}`); return { tip: "b".repeat(40), commits: 1 }; },
    removeRunRepo: async (_repo: RepoRef, runId: string) => { calls.push(`remove ${runId}`); },
    noteFailedRunImport: async (_repo: RepoRef, runId: string) => { calls.push(`failed ${runId}`); return 1; },
    parkRunImport: async (_repo: RepoRef, runId: string) => { calls.push(`park ${runId}`); },
  } as unknown as LeftoverRunCache & Pick<RepoCache, "runRepoRecords">;
}

describe("settleEarlierRuns", () => {
  it("takes the commits of an earlier run of the same branch before the new run opens, and removes its git dir", async () => {
    const calls: string[] = [];
    const lines = await settleEarlierRuns(cacheOf([recordOf({})], calls), access("MADE"), REPO, "feature-1", "run-2");

    assert.deepEqual(calls, ["import run-1", "remove run-1"]);
    assert.match(lines[0], /run run-1 of shop: its branch is in the repo, its git dir is removed/);
  });

  it("settles an earlier run that made no commit: nothing to take, its git dir goes", async () => {
    const calls: string[] = [];
    const lines = await settleEarlierRuns(cacheOf([recordOf({})], calls), access("NOTHING"), REPO, "feature-1", "run-2");

    assert.deepEqual(calls, ["remove run-1"]);
    assert.match(lines[0], /no commit to take/);
  });

  it("leaves the runs of other branches and other repos, the run itself, and a run parked after its tries or a refusal", async () => {
    const calls: string[] = [];
    const records = [recordOf({ runId: "run-3", branch: "feature-2" }), recordOf({ runId: "run-4", repo: "blog" }), recordOf({ runId: "run-2" }), recordOf({ runId: "run-5", attempts: 3 }), recordOf({ runId: "run-6", refusal: "control files" })];

    assert.deepEqual(await settleEarlierRuns(cacheOf(records, calls), access("MADE"), REPO, "feature-1", "run-2"), []);
    assert.deepEqual(calls, []);
  });

  it("keeps the git dir and says why when there is no sandbox service, and does not throw", async () => {
    const calls: string[] = [];
    const lines = await settleEarlierRuns(cacheOf([recordOf({})], calls), null, REPO, "feature-1", "run-2");

    assert.match(lines[0], /no sandbox service .* its git dir is kept/);
    assert.deepEqual(calls, []);
  });
});
