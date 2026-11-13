import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BackgroundRequest, CommandRequest, CommandResult, OpenSandboxRequest, SandboxAnswer, SandboxClient } from "@powerloom/sandbox";
import { RunSandboxHandle } from "./RunSandboxHandle";
import type { RunWorktree } from "./models/RunWorktree";
import type { SandboxAccess } from "./models/SandboxAccess";
import { createSandboxShell } from "./createSandboxShell";
import { SandboxShell } from "./SandboxShell";

const WORKTREE = "/repo-cache/.worktrees/team/app/feature-1";
const worktree: RunWorktree = { repo: "app", path: WORKTREE, runRepo: "/repo-cache/.runs/team/app/run-9", objectsDir: "/repo-cache/team/app/.git/objects" };
const info = { id: "box1", owner: "powerloom-run-9", expiresAt: "2026-11-12T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const finished: CommandResult = { exitCode: 0, output: "done", truncated: false, timedOut: false, durationMs: 120, outputFile: "/workspace/.out/1.log", folder: WORKTREE };

// A sandbox service that records what it is asked and answers each command from `answer`.
class FakeService {
  readonly opened: OpenSandboxRequest[] = [];
  readonly commands: CommandRequest[] = [];
  readonly background: BackgroundRequest[] = [];
  readonly cancelled: string[] = [];
  answers: (() => SandboxAnswer<CommandResult>)[] = [];
  /** A command waits for this before it answers. */
  gate: Promise<void> = Promise.resolve();

  client(): Partial<SandboxClient> {
    return {
      open: async (request) => { this.opened.push(request); return { ok: true, value: info }; },
      run: async (_id, request) => { this.commands.push(request); await this.gate; return this.answers.shift()?.() ?? { ok: true, value: finished }; },
      cancelCommand: async (_id, callId) => { this.cancelled.push(callId); return { ok: true, value: { stopped: true } }; },
      startBackground: async (_id, request) => { this.background.push(request); return { ok: true, value: { sessionId: "ab12", output: "listening on 5173", truncated: false, running: true, exitCode: null, outputFile: "/workspace/.out/bg-1.log", pgidFile: "/workspace/.out/bg-1.pgid" } }; },
    };
  }
}

function shellFor(service: FakeService, slot: { current: RunWorktree | null } = { current: worktree }, env: Record<string, string> = {}) {
  const access = { client: service.client() as SandboxClient, url: "http://sandbox:3300", feeds: [], packageHosts: [], image: "general", packageCache: "work-projects", buildCommands: [] } as SandboxAccess;
  const handle = new RunSandboxHandle(access, slot);

  handle.identify({ owner: "powerloom-run-9", ttlMinutes: 70 });

  return { shell: new SandboxShell(handle, env), handle };
}

const call = (fields: Partial<Parameters<SandboxShell["run"]>[0]> = {}) => ({ command: "git status", cwd: WORKTREE, timeoutMs: null, callId: "toolu_01", background: false, ...fields });

describe("SandboxShell", () => {
  it("runs a command in the sandbox with the worktree mounted at the runner's paths, from the shell's folder", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service, { current: worktree }, { GIT_AUTHOR_NAME: "Ada" });

    const ran = await shell.run(call({ cwd: `${WORKTREE}/src`, timeoutMs: 5_000 }));

    assert.deepEqual(service.opened, [{ owner: "powerloom-run-9", ttlMinutes: 70, image: "general", packageCache: "work-projects", worktree: { path: WORKTREE, runRepo: worktree.runRepo, objectsDir: worktree.objectsDir } }]);
    assert.deepEqual(service.commands, [{ command: "git status", cwd: `${WORKTREE}/src`, timeoutMs: 5_000, callId: "toolu_01", env: { GIT_AUTHOR_NAME: "Ada" } }]);
    assert.deepEqual(ran, { exitCode: 0, output: "done", folder: WORKTREE });
  });

  it("opens one sandbox for all the calls of a run, in parallel too", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await Promise.all([shell.run(call()), shell.run(call({ callId: "toolu_02" })), shell.run(call({ callId: "toolu_03" }))]);

    assert.equal(service.opened.length, 1);
    assert.equal(service.commands.length, 3);
  });

  it("gives a run without a worktree a sandbox with an empty /workspace to work in", async () => {
    const service = new FakeService();
    const { shell, handle } = shellFor(service, { current: null });

    await shell.run(call({ cwd: "C:/Users/run/temp" }));

    assert.equal(service.opened[0].worktree, undefined);
    assert.equal(service.commands[0].cwd, "/workspace");
    assert.equal(handle.mounted, null);
  });

  it("starts a call whose folder is outside the worktree in the worktree's root, and ignores a folder outside it that the command ended in", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    service.answers.push(() => ({ ok: true, value: { ...finished, folder: "/tmp" } }));

    const ran = await shell.run(call({ cwd: "/home/node" }));

    assert.equal(service.commands[0].cwd, WORKTREE);
    assert.equal("folder" in ran, false);
  });

  it("caps the call's timeout at ten minutes and defaults it to two", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call({ timeoutMs: 3_600_000 }));
    await shell.run(call({ callId: "toolu_02" }));

    assert.deepEqual(service.commands.map((entry) => entry.timeoutMs), [600_000, 120_000]);
  });

  it("returns the exit code, and says when the command timed out", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    service.answers.push(() => ({ ok: true, value: { ...finished, exitCode: null, timedOut: true, output: "partial", durationMs: 2_000 } }));
    service.answers.push(() => ({ ok: true, value: { ...finished, exitCode: 7, output: "boom" } }));

    const timedOut = await shell.run(call());
    const failed = await shell.run(call({ callId: "toolu_02" }));

    assert.equal(timedOut.exitCode, 124);
    assert.match(timedOut.output, /partial\n\[Timed out after 2\.0 s and was killed\.\]/);
    assert.deepEqual({ exitCode: failed.exitCode, output: failed.output }, { exitCode: 7, output: "boom" });
  });

  it("fails when the sandbox cannot be reached, so the hook denies the call", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    service.answers.push(() => ({ ok: false, message: "The sandbox service at http://sandbox:3300 doesn't answer (fetch failed).", failure: "failed" }));

    await assert.rejects(shell.run(call()), /doesn't answer/);
  });

  it("fails for a run with no sandbox service, and for one that opened none", async () => {
    const handle = new RunSandboxHandle(null, { current: worktree });

    handle.identify({ owner: "powerloom-run-9", ttlMinutes: 70 });

    await assert.rejects(new SandboxShell(handle).run(call()), /no sandbox/);
  });

  it("opens a new sandbox and runs the command once more when the service lost the first", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call());
    service.answers.push(() => ({ ok: false, message: "No sandbox box1: it was closed, it expired, or the sandbox service restarted.", failure: "failed" }));

    const again = await shell.run(call({ callId: "toolu_02" }));

    assert.equal(service.opened.length, 2);
    assert.equal(service.commands.length, 3);
    assert.equal(again.exitCode, 0);
  });

  it("stops the call in the sandbox when the run is aborted, and not after it ended", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);
    const controller = new AbortController();

    await shell.run(call({ signal: controller.signal }));
    controller.abort();
    await new Promise((resolve) => setImmediate(resolve));

    assert.deepEqual(service.cancelled, []);

    const running = new AbortController();
    let release: () => void = () => undefined;

    service.gate = new Promise((resolve) => { release = resolve; });

    const pending = shell.run(call({ callId: "toolu_09", signal: running.signal }));

    await new Promise((resolve) => setTimeout(resolve, 10));
    running.abort();
    release();
    await pending;

    assert.deepEqual(service.cancelled, ["toolu_09"]);
  });

  it("starts a background call in the sandbox and says where its output is and how to stop it", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service, { current: worktree }, { GSD_MODE: "yolo" });

    const started = await shell.run(call({ command: "npm run dev", cwd: `${WORKTREE}/web`, background: true }));

    assert.deepEqual(service.background, [{ command: "npm run dev", cwd: `${WORKTREE}/web`, env: { GSD_MODE: "yolo" }, yieldMs: 1_500, maxChars: 4_000 }]);
    assert.equal(service.commands.length, 0);
    assert.equal(started.exitCode, 0);
    assert.match(started.output, /background process ab12; it is running/);
    assert.match(started.output, /tail -n 50 \/workspace\/\.out\/bg-1\.log/);
    assert.match(started.output, /kill -- -\$\(cat \/workspace\/\.out\/bg-1\.pgid\)/);
    assert.match(started.output, /First output:\nlistening on 5173/);
  });

  it("ends the processes of the run's commands before its files are read", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.quiesce();
    assert.equal(service.commands.length, 0);

    await shell.run(call());
    await shell.quiesce();

    assert.equal(service.commands.at(-1)?.command, "kill -KILL -1");
  });
});

describe("SandboxShell.nestedCustomizations", () => {
  it("lists the .claude folders the sandbox finds below the worktree's root, the top-level one left out, and looks again only after a command ran", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call());
    service.answers.push(() => ({ ok: true, value: { ...finished, output: `${WORKTREE}/web/.claude\n${WORKTREE}/api/.claude\n` } }));

    const first = await shell.nestedCustomizations();
    const again = await shell.nestedCustomizations();

    assert.deepEqual(first, [`${WORKTREE}/web/.claude`, `${WORKTREE}/api/.claude`]);
    assert.deepEqual(again, first);
    assert.equal(service.commands.filter((entry) => entry.command.startsWith("find ")).length, 1);
    assert.match(service.commands.at(-1)?.command ?? "", /-path '\/repo-cache\/.*\/feature-1'\/\.git -o -path '\/repo-cache\/.*\/feature-1'\/\.claude -o -path '\/repo-cache\/.*\/feature-1'\/\.codex \\\) -prune -o \\\( -iname \.claude -o -iname \.codex \\\) -print/);
    assert.doesNotMatch(service.commands.at(-1)?.command ?? "", /-type d/);

    await shell.run(call({ callId: "toolu_02" }));
    service.answers.push(() => ({ ok: true, value: { ...finished, output: "" } }));

    assert.deepEqual(await shell.nestedCustomizations(), []);
    assert.equal(service.commands.filter((entry) => entry.command.startsWith("find ")).length, 2);
  });

  it("has none to look for in a sandbox without the worktree, and throws when the look fails", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service, { current: null });
    const mounted = shellFor(new FakeService());

    await shell.run(call());

    assert.deepEqual(await shell.nestedCustomizations(), []);

    await mounted.shell.run(call());

    const failing = new FakeService();
    const { shell: other } = shellFor(failing);

    await other.run(call());
    failing.answers.push(() => ({ ok: false, message: "the sandbox does not answer", failure: "failed" }));

    await assert.rejects(other.nestedCustomizations(), /does not answer/);
  });
});

describe("createSandboxShell", () => {
  it("names the sandbox for the run, keeps it as long as the run may last plus ten minutes, and passes on only the commit identity and GSD's settings", async () => {
    const service = new FakeService();
    const access = { client: service.client() as SandboxClient, url: "", feeds: [], packageHosts: [], image: "", packageCache: "v", buildCommands: [] } as SandboxAccess;
    const handle = new RunSandboxHandle(access, { current: null });
    const shell = createSandboxShell(handle, { runId: "42", limits: { timeoutMs: 3_600_000 }, env: { GIT_AUTHOR_NAME: "Ada", GSD_WORKSTREAM: "x", DATABASE_URL: "postgres://secret", PATH: "/evil", BASH_ENV: "/evil" } });

    await shell.run(call({ cwd: "/anything" }));

    assert.equal(service.opened[0].owner, "powerloom-run-42");
    assert.equal(service.opened[0].ttlMinutes, 70);
    assert.deepEqual(service.commands[0].env, { GIT_AUTHOR_NAME: "Ada", GSD_WORKSTREAM: "x" });
  });
});
