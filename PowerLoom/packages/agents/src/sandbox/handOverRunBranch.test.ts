import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import type { RepoRef, RunImportOutcome, RunRepoRecord } from "@agenttools/runtime";
import type { CommandRequest, CommandResult, OpenSandboxRequest, SandboxClient } from "@powerloom/sandbox";
import { handOverLeftoverRun } from "./handOverLeftoverRun";
import { handOverRunBranch } from "./handOverRunBranch";
import { RunBundler } from "./RunBundler";
import { RunSandboxHandle } from "./RunSandboxHandle";

const WORKTREE = "/repo-cache/.worktrees/team/shop/feature-1";
const RUN_REPO = "/repo-cache/.runs/team/shop/run-9";
const OBJECTS = "/repo-cache/team/shop/.git/objects";
const REPO: RepoRef = { name: "shop", remoteUrl: "https://example.test/shop", defaultBranch: "main" };
const BASE = "a".repeat(40);
const info = { id: "box1", owner: "powerloom-run-9", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const OUTCOME: RunImportOutcome = { tip: "b".repeat(40), commits: 1 };

function answer(output: string): CommandResult {
  return { exitCode: 0, output, truncated: false, timedOut: false, durationMs: 5, outputFile: "/workspace/.out/1.log" };
}

function fakeClient(output: string, calls: string[], opened: OpenSandboxRequest[] = []): SandboxClient {
  return {
    open: async (request: OpenSandboxRequest) => { opened.push(request); calls.push("open"); return { ok: true, value: info }; },
    run: async (_id: string, request: CommandRequest) => { calls.push(`run ${request.cwd} ${request.command}`); return { ok: true, value: answer(output) }; },
    downloadFile: async (_id: string, path: string, _destination: string, maxBytes: number) => { calls.push(`download ${path} ${maxBytes}`); return { ok: true, value: { bytes: 10 } }; },
    remove: async () => { calls.push("remove"); return { ok: true, value: undefined }; },
  } as unknown as SandboxClient;
}

function handleOf(client: SandboxClient, current: { readOnly?: boolean } = {}): RunSandboxHandle {
  const access = { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
  const slot = { current: { repo: "shop", path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS, ...current }, last: null };
  const handle = new RunSandboxHandle(access, slot);

  handle.identify({ owner: "powerloom-run-9", ttlMinutes: 10 });

  return handle;
}

describe("RunBundler", () => {
  it("makes the bundle of the run's own branch since its base in the worktree, then takes the file out within the cap", async () => {
    const calls: string[] = [];
    const made = await new RunBundler(handleOf(fakeClient("MADE", calls))).make("feature-1", BASE, WORKTREE, "/tmp/out/run.bundle");

    assert.equal(made, true);
    assert.match(calls[1], new RegExp(`^run ${WORKTREE} .*git bundle create /workspace/\\.out/run\\.bundle 'refs/heads/feature-1' '\\^${BASE}'`, "s"));
    assert.equal(calls[2], `download /workspace/.out/run.bundle ${256 * 1024 * 1024}`);
  });

  it("says there is nothing to take, and takes no file, when the branch has no commit since its base", async () => {
    const calls: string[] = [];
    const made = await new RunBundler(handleOf(fakeClient("NOTHING", calls))).make("feature-1", BASE, WORKTREE, "/tmp/out/run.bundle");

    assert.equal(made, false);
    assert.equal(calls.some((call) => call.startsWith("download")), false);
  });

  it("fails when the sandbox could not make the bundle, with what it said", async () => {
    const bundler = new RunBundler(handleOf(fakeClient("fatal: bad object", [])));

    await assert.rejects(bundler.make("feature-1", BASE, WORKTREE, "/tmp/out/run.bundle"), /could not be made in its sandbox: fatal: bad object/);
  });

  it("quotes a branch name, so it cannot end the command", async () => {
    const calls: string[] = [];

    await new RunBundler(handleOf(fakeClient("NOTHING", calls))).make("x'; touch /y; '", BASE, WORKTREE, "/tmp/out/run.bundle");

    assert.ok(calls[1].includes(`'refs/heads/x'\\''; touch /y; '\\'''`), calls[1]);
  });
});

describe("handOverRunBranch", () => {
  it("hands the downloaded bundle to the repo cache and removes the temporary folder", async () => {
    const taken: { repo: RepoRef; runId: string; file: string; existed: boolean }[] = [];
    const cache = { importRunBranch: async (repo: RepoRef, runId: string, file: string) => { taken.push({ repo, runId, file, existed: existsSync(file.replace(/run\.bundle$/, "")) }); return OUTCOME; } };
    const outcome = await handOverRunBranch(cache, handleOf(fakeClient("MADE", [])), { repo: REPO, runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE });

    assert.deepEqual(outcome, OUTCOME);
    assert.equal(taken.length, 1);
    assert.equal(taken[0].runId, "run-9");
    assert.equal(taken[0].existed, true);
    assert.equal(existsSync(taken[0].file.replace(/run\.bundle$/, "")), false);
  });

  it("imports nothing and answers null when the run made no commit", async () => {
    const cache = { importRunBranch: async () => { throw new Error("must not be called"); } };

    assert.equal(await handOverRunBranch(cache, handleOf(fakeClient("NOTHING", [])), { repo: REPO, runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE }), null);
  });

  it("removes the temporary folder when the import is refused", async () => {
    let file = "";
    const cache = { importRunBranch: async (_repo: RepoRef, _runId: string, bundle: string) => { file = bundle; throw new Error("refused"); } };

    await assert.rejects(handOverRunBranch(cache, handleOf(fakeClient("MADE", [])), { repo: REPO, runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE }), /refused/);
    assert.equal(existsSync(file.replace(/run\.bundle$/, "")), false);
  });
});

describe("handOverLeftoverRun", () => {
  const record: RunRepoRecord = { repo: "shop", runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS, checkout: "/repo-cache/team/shop" };

  it("makes the bundle in a throwaway sandbox that has everything mounted read-only, runs git in the worktree, and always removes that sandbox", async () => {
    const calls: string[] = [];
    const opened: OpenSandboxRequest[] = [];
    const cache = { importRunBranch: async () => OUTCOME };
    const access = { client: fakeClient("MADE", calls, opened), url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };

    assert.equal(await handOverLeftoverRun(cache, access, record, REPO), true);
    assert.equal(opened[0].worktree?.readOnly, true);
    assert.equal(opened[0].worktree?.runRepo, RUN_REPO);
    assert.match(opened[0].owner, /import-run-9$/);
    assert.match(calls[1], new RegExp(`^run ${WORKTREE} `));
    assert.equal(calls.at(-1), "remove");
  });

  it("answers false for a run with no new commit, and still removes its sandbox", async () => {
    const calls: string[] = [];
    const access = { client: fakeClient("NOTHING", calls), url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };

    assert.equal(await handOverLeftoverRun({ importRunBranch: async () => OUTCOME }, access, record, REPO), false);
    assert.equal(calls.at(-1), "remove");
  });

  it("removes its sandbox when the import fails", async () => {
    const calls: string[] = [];
    const access = { client: fakeClient("MADE", calls), url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
    const cache = { importRunBranch: async () => { throw new Error("refused"); } };

    await assert.rejects(handOverLeftoverRun(cache, access, record, REPO), /refused/);
    assert.equal(calls.at(-1), "remove");
  });
});
