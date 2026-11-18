import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import type { RepoRef, RunImportOutcome, RunRepoRecord } from "@agenttools/runtime";
import type { CommandRequest, CommandResult, OpenSandboxRequest, SandboxClient } from "@powerloom/sandbox";
import { handOverLeftoverRun } from "./handOverLeftoverRun";
import { handOverRunBranch } from "./handOverRunBranch";
import type { SandboxAccess } from "./models/SandboxAccess";
import { RunBundler } from "./RunBundler";
import { isGone, RunSandboxHandle } from "./RunSandboxHandle";

const WORKTREE = "/repo-cache/.worktrees/team/shop/feature-1";
const RUN_REPO = "/repo-cache/.runs/team/shop/run-9";
const OBJECTS = "/repo-cache/team/shop/.git/objects";
const REPO: RepoRef = { name: "shop", remoteUrl: "https://example.test/shop", defaultBranch: "main" };
const BASE = "a".repeat(40);
const info = { id: "box1", owner: "powerloom-run-9", expiresAt: "2026-10-29T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const OUTCOME: RunImportOutcome = { tip: "b".repeat(40), commits: 1 };
const RUN = { repo: REPO, runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS };

function answer(output: string): CommandResult {
  return { exitCode: 0, output, truncated: false, timedOut: false, durationMs: 5, outputFile: "/workspace/.out/1.log" };
}

interface Seen {
  calls: string[];
  opened: OpenSandboxRequest[];
  requests: CommandRequest[];
}

function seen(): Seen {
  return { calls: [], opened: [], requests: [] };
}

function fakeClient(output: string, log: Seen): SandboxClient {
  return {
    open: async (request: OpenSandboxRequest) => { log.opened.push(request); log.calls.push("open"); return { ok: true, value: info }; },
    run: async (_id: string, request: CommandRequest) => { log.requests.push(request); log.calls.push(`run ${request.cwd} ${request.command}`); return { ok: true, value: answer(output) }; },
    downloadFile: async (_id: string, path: string, _destination: string, maxBytes: number) => { log.calls.push(`download ${path} ${maxBytes}`); return { ok: true, value: { bytes: 10 } }; },
    remove: async () => { log.calls.push("remove"); return { ok: true, value: undefined }; },
  } as unknown as SandboxClient;
}

function accessOf(client: SandboxClient): SandboxAccess {
  return { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };
}

function handleOf(client: SandboxClient): RunSandboxHandle {
  const handle = new RunSandboxHandle(accessOf(client), { current: { repo: "shop", path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS }, last: null });

  handle.identify({ owner: "powerloom-run-9", ttlMinutes: 10 });

  return handle;
}

describe("RunBundler", () => {
  it("makes the bundle of the run's own branch since its base in the worktree, then takes the file out within the cap", async () => {
    const log = seen();
    const made = await new RunBundler(handleOf(fakeClient("MADE", log))).make("feature-1", BASE, WORKTREE, RUN_REPO, "/tmp/out/run.bundle");

    assert.equal(made, true);
    assert.match(log.calls[1], new RegExp(`^run ${WORKTREE} .*git --git-dir='${RUN_REPO}' bundle create /workspace/\\.out/run\\.bundle 'refs/heads/feature-1' '\\^${BASE}'`, "s"));
    assert.match(log.calls[1], new RegExp(`git --git-dir='${RUN_REPO}' rev-parse --verify`), "the run's git dir is named, not found through the worktree's .git file");
    assert.equal(log.calls[2], `download /workspace/.out/run.bundle ${256 * 1024 * 1024}`);
  });

  it("asks for the shell that reads no profile: the command is the runner's own", async () => {
    const log = seen();

    await new RunBundler(handleOf(fakeClient("NOTHING", log))).make("feature-1", BASE, WORKTREE, RUN_REPO, "/tmp/out/run.bundle");

    assert.equal(log.requests[0].plain, true);
  });

  it("says there is nothing to take, and takes no file, when the branch has no commit since its base", async () => {
    const log = seen();
    const made = await new RunBundler(handleOf(fakeClient("NOTHING", log))).make("feature-1", BASE, WORKTREE, RUN_REPO, "/tmp/out/run.bundle");

    assert.equal(made, false);
    assert.equal(log.calls.some((call) => call.startsWith("download")), false);
  });

  it("fails when the sandbox could not make the bundle, with what it said", async () => {
    const bundler = new RunBundler(handleOf(fakeClient("fatal: bad object", seen())));

    await assert.rejects(bundler.make("feature-1", BASE, WORKTREE, RUN_REPO, "/tmp/out/run.bundle"), /could not be made in its sandbox: fatal: bad object/);
  });

  it("quotes a branch name, so it cannot end the command", async () => {
    const log = seen();

    await new RunBundler(handleOf(fakeClient("NOTHING", log))).make("x'; touch /y; '", BASE, WORKTREE, RUN_REPO, "/tmp/out/run.bundle");

    assert.ok(log.calls[1].includes(`'refs/heads/x'\\''; touch /y; '\\'''`), log.calls[1]);
  });
});

describe("handOverRunBranch", () => {
  it("makes the bundle in a throwaway sandbox of its own that has everything mounted read-only, hands the file to the repo cache, and removes the sandbox and the temporary folder", async () => {
    const log = seen();
    const taken: { repo: RepoRef; runId: string; file: string; existed: boolean }[] = [];
    const cache = { importRunBranch: async (repo: RepoRef, runId: string, file: string) => { taken.push({ repo, runId, file, existed: existsSync(file.replace(/run\.bundle$/, "")) }); return OUTCOME; } };

    assert.deepEqual(await handOverRunBranch(cache, accessOf(fakeClient("MADE", log)), RUN), OUTCOME);
    assert.equal(log.opened.length, 1);
    assert.equal(log.opened[0].worktree?.readOnly, true);
    assert.equal(log.opened[0].worktree?.runRepo, RUN_REPO);
    assert.match(log.opened[0].owner, /import-run-9$/);
    assert.equal(log.requests[0].plain, true);
    assert.equal(log.calls.at(-1), "remove");
    assert.equal(taken.length, 1);
    assert.equal(taken[0].runId, "run-9");
    assert.equal(taken[0].existed, true);
    assert.equal(existsSync(taken[0].file.replace(/run\.bundle$/, "")), false);
  });

  it("imports nothing and answers null when the run made no commit, and still removes the sandbox", async () => {
    const log = seen();
    const cache = { importRunBranch: async () => { throw new Error("must not be called"); } };

    assert.equal(await handOverRunBranch(cache, accessOf(fakeClient("NOTHING", log)), RUN), null);
    assert.equal(log.calls.at(-1), "remove");
  });

  it("removes the temporary folder when the import is refused", async () => {
    let file = "";
    const cache = { importRunBranch: async (_repo: RepoRef, _runId: string, bundle: string) => { file = bundle; throw new Error("refused"); } };

    await assert.rejects(handOverRunBranch(cache, accessOf(fakeClient("MADE", seen())), RUN), /refused/);
    assert.equal(existsSync(file.replace(/run\.bundle$/, "")), false);
  });

  it("fails with the sandbox's reason when it cannot make the bundle, and removes it", async () => {
    const log = seen();

    await assert.rejects(handOverRunBranch({ importRunBranch: async () => OUTCOME }, accessOf(fakeClient("fatal: bad object", log)), RUN), /could not be made in its sandbox: fatal: bad object/);
    assert.equal(log.calls.at(-1), "remove");
  });

  it("fails, keeping the git dir, where the host has no sandbox service", async () => {
    await assert.rejects(handOverRunBranch({ importRunBranch: async () => OUTCOME }, null, RUN), /no sandbox service/);
  });
});

describe("RunSandboxHandle.quiesce", () => {
  it("removes the run's sandbox, so Docker ends every process in it at once, and the next use opens a fresh one", async () => {
    const log = seen();
    const handle = handleOf(fakeClient("ok", log));

    await handle.run({ command: "true", timeoutMs: 1000 });
    await handle.quiesce();

    assert.equal(log.calls.at(-1), "remove");
    assert.equal(handle.state.info, null);

    await handle.run({ command: "true", timeoutMs: 1000 });

    assert.equal(log.opened.length, 2);
  });

  it("runs no command in the sandbox: nothing the agent wrote there can answer for it", async () => {
    const log = seen();
    const handle = handleOf(fakeClient("ok", log));

    await handle.run({ command: "true", timeoutMs: 1000 });
    await handle.quiesce();

    assert.equal(log.requests.length, 1);
  });

  it("does nothing while no sandbox is open", async () => {
    const log = seen();

    await handleOf(fakeClient("ok", log)).quiesce();

    assert.deepEqual(log.calls, []);
  });

  it("counts a sandbox the service no longer has (a 404 No sandbox) as removed", async () => {
    const log = seen();
    const client = { ...fakeClient("ok", log), remove: async () => ({ ok: false, message: "No sandbox box1: it was closed, it expired, or the sandbox service restarted.", failure: "failed" }) } as unknown as SandboxClient;
    const handle = handleOf(client);

    await handle.run({ command: "true", timeoutMs: 1000 });
    await handle.quiesce();

    assert.equal(handle.state.info, null);
  });

  it("counts a sandbox the disk guard stopped and removed as removed, so the run's branch is still handed over (KI-010)", async () => {
    const log = seen();
    const message = "The sandbox box1 was stopped and removed because the workspace uses 900 MB, over its 400 MB cap; everything in it is gone. Open a new one with sandbox_open.";
    const client = { ...fakeClient("ok", log), remove: async () => ({ ok: false, message, failure: "failed" }) } as unknown as SandboxClient;
    const handle = handleOf(client);

    await handle.run({ command: "true", timeoutMs: 1000 });
    await handle.quiesce();

    assert.equal(handle.state.info, null);
    assert.equal(isGone(message), true);
    assert.equal(isGone("the service is down"), false);
  });

  it("opens its next sandbox read-only, not as a refusal: a late call is answered by a worktree it cannot write, and `rearm` is for a run that starts again", async () => {
    const log = seen();
    const handle = handleOf(fakeClient("ok", log));

    await handle.run({ command: "true", timeoutMs: 1000 });
    await handle.quiesce();
    await handle.run({ command: "echo late", timeoutMs: 1000 });

    assert.equal(log.opened[0].worktree?.readOnly, undefined);
    assert.equal(log.opened[1].worktree?.readOnly, true);

    handle.forget();
    handle.rearm();
    await handle.run({ command: "true", timeoutMs: 1000 });

    assert.equal(log.opened[2].worktree?.readOnly, undefined);
  });

  it("throws when the sandbox could not be removed, and forgets it all the same", async () => {
    const log = seen();
    const client = { ...fakeClient("ok", log), remove: async () => ({ ok: false, message: "the service is down", failure: "failed" }) } as unknown as SandboxClient;
    const handle = handleOf(client);

    await handle.run({ command: "true", timeoutMs: 1000 });

    await assert.rejects(handle.quiesce(), /could not be removed, so its processes may still be running: the service is down/);
    assert.equal(handle.state.info, null);
  });
});

describe("handOverLeftoverRun", () => {
  const record: RunRepoRecord = { repo: "shop", runId: "run-9", branch: "feature-1", base: BASE, worktree: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS, checkout: "/repo-cache/team/shop" };

  it("takes the branch of a run that was cut off through the same throwaway sandbox, and answers true", async () => {
    const log = seen();

    assert.equal(await handOverLeftoverRun({ importRunBranch: async () => OUTCOME }, accessOf(fakeClient("MADE", log)), record, REPO), true);
    assert.equal(log.opened[0].worktree?.readOnly, true);
    assert.match(log.calls[1], new RegExp(`^run ${WORKTREE} .*--git-dir='${RUN_REPO}'`, "s"));
    assert.equal(log.calls.at(-1), "remove");
  });

  it("answers false for a run with no new commit", async () => {
    assert.equal(await handOverLeftoverRun({ importRunBranch: async () => OUTCOME }, accessOf(fakeClient("NOTHING", seen())), record, REPO), false);
  });
});
