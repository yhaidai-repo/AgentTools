import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RunImportRefusedError, type RepoRef, type RunRepoRecord } from "@agenttools/runtime";
import type { CommandResult, SandboxClient } from "@powerloom/sandbox";
import { runOwnerPrefix } from "../devHubTools";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import { MAX_IMPORT_ATTEMPTS, canStillBeTried, importLeftoverRun } from "./importLeftoverRun";
import type { LeftoverRunCache } from "./models/LeftoverRunCache";

const BASE = "a".repeat(40);
const record: RunRepoRecord = { repo: "shop", runId: "run-9", branch: "feature-1", base: BASE, worktree: "/c/.worktrees/v/shop/f", runRepo: "/c/.runs/v/shop/run-9", objectsDir: "/c/v/shop/.git/objects", checkout: "/c/v/shop" };
const info = { id: "box1", owner: "o", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "i", toolchains: "" };
const answer = (output: string): CommandResult => ({ exitCode: 0, output, truncated: false, timedOut: false, durationMs: 1, outputFile: "/workspace/.out/1.log" });

function access(output: string, calls: string[], listed: { ok: true; value: { id: string; owner: string; expiresAt: string }[] } | { ok: false; message: string; failure: "failed" } = { ok: true, value: [] }): SandboxAccess {
  const client = {
    list: async () => { calls.push("sandbox list"); return listed; },
    open: async () => { calls.push("sandbox open"); return { ok: true, value: info }; },
    run: async () => ({ ok: true, value: answer(output) }),
    downloadFile: async () => ({ ok: true, value: { bytes: 1 } }),
    remove: async () => ({ ok: true, value: undefined }),
  } as unknown as SandboxClient;

  return { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
}

function cache(calls: string[], options: { importFails?: boolean; refuses?: boolean } = {}): LeftoverRunCache {
  let attempts = 0;

  return {
    importRunBranch: async () => {
      calls.push("import");

      if (options.refuses) {
        throw new RunImportRefusedError("the run's commits add .claude/settings.json");
      }

      if (options.importFails) {
        throw new Error("refused: control files");
      }

      return { tip: "b".repeat(40), commits: 1 };
    },
    removeRunRepo: async (_repo: RepoRef, runId: string) => { calls.push(`remove ${runId}`); },
    noteFailedRunImport: async () => ++attempts,
    parkRunImport: async (_repo: RepoRef, runId: string, reason: string) => { calls.push(`park ${runId} ${reason}`); },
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
    assert.deepEqual(calls, ["sandbox list", "sandbox open", "import", "remove run-9"]);
  });

  it("removes the git dir of a run with no commit to take", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("NOTHING", calls), record);

    assert.match(line, /no commit to take, its git dir is removed/);
    assert.equal(calls.at(-1), "remove run-9");
  });

  it("keeps the git dir and counts the try when the import fails for a reason that may pass (a sandbox that could not be reached), and parks it after the last try", async () => {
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

  it("parks a run whose bundle the runner refused at once, with the reason, and keeps its git dir: the same bundle would be refused again", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls, { refuses: true }), access("MADE", calls), record);

    assert.match(line, /its bundle was refused \(the run's commits add \.claude\/settings\.json\); its git dir is kept for a person and not tried again/);
    assert.ok(calls.includes("park run-9 the run's commits add .claude/settings.json"));
    assert.equal(calls.some((call) => call.startsWith("remove")), false);
  });
});

describe("importLeftoverRun while the run's own sandbox is still registered", () => {
  const OWN = { id: "box1", owner: `${runOwnerPrefix()}${record.runId}`, expiresAt: "2026-10-29T12:00:00.000Z" };

  it("leaves the run alone, keeps its git dir, and says why, when the service still lists its sandbox: it can still write the git dir", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("MADE", calls, { ok: true, value: [OWN] }), record);

    assert.match(line, /its own sandbox is still registered with the sandbox service; its git dir is kept/);
    assert.deepEqual(calls, ["sandbox list"], "no throwaway sandbox, no import, nothing removed");
  });

  it("does not take the sandbox of another run for the run's own: the owner has to be exactly the run's", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("MADE", calls, { ok: true, value: [{ ...OWN, owner: `${runOwnerPrefix()}${record.runId}1` }] }), record);

    assert.match(line, /its branch is in the repo/);
    assert.ok(calls.includes("import"));
  });

  it("leaves the run alone when the service cannot say", async () => {
    const calls: string[] = [];
    const line = await importLeftoverRun(cache(calls), access("MADE", calls, { ok: false, message: "the service is down", failure: "failed" }), record);

    assert.match(line, /could not say whether its sandbox is gone \(the service is down\); its git dir is kept/);
    assert.equal(calls.includes("import"), false);
  });

  it("asks nothing for a run already taken, which only loses its git dir", async () => {
    const calls: string[] = [];

    await importLeftoverRun(cache(calls), access("MADE", calls, { ok: true, value: [OWN] }), { ...record, isImported: true });

    assert.deepEqual(calls, ["remove run-9"]);
  });
});

describe("canStillBeTried", () => {
  it("is false for a run parked after its tries or because its bundle was refused, true for the rest", () => {
    assert.equal(canStillBeTried(record), true);
    assert.equal(canStillBeTried({ ...record, attempts: MAX_IMPORT_ATTEMPTS - 1 }), true);
    assert.equal(canStillBeTried({ ...record, attempts: MAX_IMPORT_ATTEMPTS }), false);
    assert.equal(canStillBeTried({ ...record, refusal: "control files" }), false);
  });
});
