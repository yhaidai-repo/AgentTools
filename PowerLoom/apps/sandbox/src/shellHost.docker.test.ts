import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { SandboxRegistry } from "./docker/SandboxRegistry";
import type { Sandbox } from "./docker/Sandbox";
import type { SandboxConfig } from "./models/SandboxConfig";
import { OBJECTS_DIR, RUN_REPO, WORKTREE, WorktreeVolume } from "./testing/WorktreeVolume";

// The sandbox as the agents' shell host (design §2.4), against real Docker (opt-in: SANDBOX_DOCKER_IT=1): the folder a call ends in,
// processes that must not outlive their call, cancel, the output cut, per-call variables, and a process kept in the background.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const volume = new WorktreeVolume(docker);

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 60_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null, worktreeVolume: volume.name, worktreeRoot: "/repo-cache" } as SandboxConfig;
}

describe("the sandbox as a shell host (real Docker)", { skip: !enabled }, () => {
  let registry: SandboxRegistry;
  let sandbox: Sandbox;

  async function call(command: string, extra: { cwd?: string; timeoutMs?: number; callId?: string; env?: Record<string, string> } = {}) {
    const result = await sandbox.commands.run({ command, cwd: extra.cwd ?? WORKTREE, timeoutMs: extra.timeoutMs ?? 30_000, callId: extra.callId, env: extra.env });

    assert.ok(result.ok, result.ok ? "" : result.reason);

    return result.value;
  }

  // The pattern's first letter in brackets, so the shell that runs pgrep (whose command line holds the pattern) is not counted.
  const countOf = async (name: string) => Number((await call(`pgrep -c -f '[${name[0]}]${name.slice(1)}' || true`)).output.trim().split("\n")[0]);

  before(async () => {
    await volume.create();
    registry = new SandboxRegistry(docker, config());

    const opened = await registry.open({ owner: `${OWNER_PREFIX}run-shell`, ttlMinutes: 10, worktree: { path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS_DIR } });

    assert.ok(opened.ok, opened.ok ? "" : opened.reason);
    sandbox = opened.value;
  });

  after(async () => {
    await registry?.removeWhere(() => true);
    await volume.remove();
  });

  it("returns the output and the exit code, and the folder the command ended in", async () => {
    const result = await call("mkdir -p sub/deeper && cd sub/deeper && echo here && exit 3");

    assert.equal(result.output.trim(), "here");
    assert.equal(result.exitCode, 3);
    assert.equal(result.folder, `${WORKTREE}/sub/deeper`);
    assert.match(result.outputFile, /^\/workspace\/\.out\/\d+\.log$/);
  });

  it("reports the folder of a call that changed nothing, and of one run from a sub folder", async () => {
    assert.equal((await call("true")).folder, WORKTREE);
    assert.equal((await call("pwd", { cwd: `${WORKTREE}/sub` })).folder, `${WORKTREE}/sub`);
  });

  it("does not leave a command's background process behind, and does not wait for it", async () => {
    const started = Date.now();
    const result = await call("sleep 300 & echo launched");

    assert.equal(result.output.trim(), "launched");
    assert.ok(Date.now() - started < 10_000, `took ${Date.now() - started} ms`);
    assert.equal(await countOf("sleep 300"), 0);
  });

  it("kills a command at its timeout together with what it started", async () => {
    const result = await call("sleep 200 & sleep 100", { timeoutMs: 2_000 });

    assert.equal(result.timedOut, true);
    assert.equal(result.exitCode, null);
    assert.equal(await countOf("sleep 200"), 0);
    assert.equal(await countOf("sleep 100"), 0);
  });

  it("cancels a running call by its name", async () => {
    const running = call("sleep 120", { callId: "call-cancel-1", timeoutMs: 50_000 });

    await new Promise((resolve) => setTimeout(resolve, 1_500));

    assert.deepEqual(await sandbox.commands.cancel("call-cancel-1"), true);

    const result = await running;

    assert.ok(result.durationMs < 20_000);
    assert.notEqual(result.exitCode, 0);
    assert.equal(await countOf("sleep 120"), 0);
    assert.equal(await sandbox.commands.cancel("call-cancel-1"), false);
  });

  it("keeps the head and the tail of a long output and the whole in a file", async () => {
    const result = await call("yes 'a line of output' | head -n 20000");
    const whole = await call(`wc -l < ${result.outputFile}`);

    assert.equal(result.truncated, true);
    assert.ok(result.output.length <= 30_200, `${result.output.length} characters`);
    assert.match(result.output, /characters cut; the whole output is in \/workspace\/\.out\/\d+\.log\]/);
    assert.equal(whole.output.trim(), "20000");
  });

  it("gives a call its own variables: the commit identity, and refuses nothing else here", async () => {
    const result = await call("git commit -q --allow-empty -m x && git log -1 --format=%an", { env: { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" } });

    assert.equal(result.output.trim(), "Ada User");
  });

  it("runs a process in the background, reads its output later and stops it with everything it started", async () => {
    const started = await sandbox.commands.startBackground({ command: "for i in $(seq 1 400); do echo tick $i; sleep 0.25; done", cwd: WORKTREE, yieldMs: 1_500, maxChars: 4_000 });

    assert.ok(started.ok, started.ok ? "" : started.reason);
    assert.match(started.value.output, /tick 1/);
    assert.equal(started.value.running, true);
    assert.match(started.value.outputFile, /^\/workspace\/\.out\/bg-\d+\.log$/);

    await new Promise((resolve) => setTimeout(resolve, 1_000));

    const later = await sandbox.commands.writeStdin(started.value.sessionId, { chars: "", yieldMs: 200, maxChars: 4_000 });
    const file = await call(`tail -n 1 ${started.value.outputFile}`);

    assert.ok(later.ok && /tick \d+/.test(later.value.output));
    assert.match(file.output, /tick \d+/);
    assert.ok((await countOf("seq 1 400")) >= 1);

    const stopped = await sandbox.commands.stopBackground(started.value.sessionId);

    assert.ok(stopped.ok, stopped.ok ? "" : stopped.reason);
    assert.equal(await countOf("seq 1 400"), 0);
    assert.equal(await countOf("sleep 0.25"), 0);
  });

  it("refuses to stop a background process that is not one", async () => {
    const stopped = await sandbox.commands.stopBackground("nope");

    assert.equal(stopped.ok, false);
  });
});
