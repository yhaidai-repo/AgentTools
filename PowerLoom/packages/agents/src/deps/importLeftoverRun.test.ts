import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RepoRef, RunRepoRecord } from "@agenttools/runtime";
import type { CommandResult, SandboxClient } from "@powerloom/sandbox";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import { MAX_IMPORT_ATTEMPTS, importLeftoverRun } from "./importLeftoverRun";
import type { LeftoverRunCache } from "./models/LeftoverRunCache";

const BASE = "a".repeat(40);
const record: RunRepoRecord = { repo: "shop", runId: "run-9", branch: "feature-1", base: BASE, worktree: "/c/.worktrees/v/shop/f", runRepo: "/c/.runs/v/shop/run-9", objectsDir: "/c/v/shop/.git/objects", checkout: "/c/v/shop" };
const info = { id: "box1", owner: "o", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "i", toolchains: "" };
const answer = (output: string): CommandResult => ({ exitCode: 0, output, truncated: false, timedOut: false, durationMs: 1, outputFile: "/workspace/.out/1.log" });

function access(output: string, calls: string[]): SandboxAccess {
  const client = {
    open: async () => { calls.push("sandbox open"); return { ok: true, value: info }; },
    run: async () => ({ ok: true, value: answer(output) }),
    downloadFile: async () => ({ ok: true, value: { bytes: 1 } }),
    remove: async () => ({ ok: true, value: undefined }),
  } as unknown as SandboxClient;

  return { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
}

function cache(calls: string[], options: { importFails?: boolean } = {}): LeftoverRunCache {
  let attempts = 0;

  return {
    importRunBranch: async () => {
      calls.push("import");

      if (options.importFails) {
        throw new Error("refused: control files");
      }

      return { tip: "b".repeat(40), commits: 1 };
    },
    removeRunRepo: async (_repo: RepoRef, runId: string) => { calls.push(`remove ${runId}`); },
    noteFailedRunImport: async () => ++attempts,
  } as unknown as LeftoverRunCache;
}

describe("importLeftoverRun", () => {
  it("keeps a run repo whose branch was not taken when there is no sandbox service, and says so", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), null, record);

    assert.match(line, /no sandbox service .* its git dir is kept/);
    assert.deepEqual(calls, []);
  });

  it("removes the git dir of a run whose branch is already in the repo even without a sandbox service", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), null, { ...record, isImported: true });

    assert.match(line, /its branch is in the repo, its git dir is removed/);
    assert.deepEqual(calls, ["remove run-9"]);
  });

  it("takes the branch through a throwaway sandbox, then removes the git dir", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("MADE", calls), record);

    assert.match(line, /its branch is in the repo/);
    assert.deepEqual(calls, ["sandbox open", "import", "remove run-9"]);
  });

  it("removes the git dir of a run with no commit to take", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("NOTHING", calls), record);

    assert.match(line, /no commit to take, its git dir is removed/);
    assert.equal(calls.at(-1), "remove run-9");
  });

  it("keeps the git dir and counts the try when the import is refused, and parks it after the last try", async () => {
    const calls: string[] = [];
    const failing = cache(calls, { importFails: true });
    const lines: string[] = [];

    for (let attempt = 0; attempt < MAX_IMPORT_ATTEMPTS; attempt++) {
      lines.push(await importLeftoverRun(failing, access("MADE", calls), record));
    }

    assert.match(lines[0], /refused: control files\); try 1 of 3; its git dir is kept/);
    assert.match(lines[2], /tried 3 times; its git dir is kept for a person and not tried again/);
    assert.equal(calls.some((call) => call.startsWith("remove")), false);
  });
});
