import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BackgroundRequest, CommandRequest, CommandResult, OpenSandboxRequest, SandboxAnswer, SandboxClient } from "@powerloom/sandbox";
import { RunSandboxHandle } from "./RunSandboxHandle";
import type { RunWorktree } from "./models/RunWorktree";
import type { SandboxAccess } from "./models/SandboxAccess";
import { createSandboxShell } from "./createSandboxShell";
import { SandboxShell } from "./SandboxShell";
import { customizationLookCommand } from "./customizationLook";
import type { StartCommit } from "./models/StartCommit";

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
  readonly removed: string[] = [];
  answers: (() => SandboxAnswer<CommandResult>)[] = [];
  /** A command waits for this before it answers. */
  gate: Promise<void> = Promise.resolve();

  client(): Partial<SandboxClient> {
    return {
      open: async (request) => { this.opened.push(request); return { ok: true, value: info }; },
      run: async (_id, request) => { this.commands.push(request); await this.gate; return this.answers.shift()?.() ?? { ok: true, value: finished }; },
      remove: async (id) => { this.removed.push(id); return { ok: true, value: { owners: [info.owner] } }; },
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
    assert.match(started.output, /While it runs, skills and sub-agents are refused/);
  });

  it("puts the untrusted-data note in front of what a background call starts with once the sandbox holds a copied attachment", async () => {
    const service = new FakeService();
    const { shell, handle } = shellFor(service);

    const before = await shell.run(call({ command: "npm run dev", background: true }));

    handle.state.hasCopies = true;

    const after = await shell.run(call({ command: "npm run dev", background: true }));

    assert.doesNotMatch(before.output, /Untrusted data/);
    assert.match(after.output, /^\[Untrusted data: this sandbox holds files copied from attachments/);
    assert.match(after.output, /background process ab12/);
  });

  it("does not make a call again when the service stopped the sandbox for its disk, tells the agent why, and opens a new sandbox for the next call", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    service.answers = [() => ({ ok: false, message: "The sandbox box1 was stopped and removed because the workspace uses 900 MB, over its 400 MB cap; everything in it is gone. Open a new one with sandbox_open." } as SandboxAnswer<CommandResult>)];

    await assert.rejects(shell.run(call({ command: "make big" })), /was stopped and removed because the workspace uses 900 MB/);

    const next = await shell.run(call({ command: "git status" }));

    assert.equal(service.commands.length, 2, "the stopped call was not made again");
    assert.equal(service.opened.length, 2, "the next call opened a new sandbox");
    assert.equal(next.exitCode, 0);
  });

  it("ends the processes of the run's commands before its files are read, by removing its sandbox, and runs no command in it for that", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.quiesce();
    assert.deepEqual(service.removed, []);

    await shell.run(call());
    await shell.quiesce();

    assert.deepEqual(service.removed, ["box1"]);
    assert.equal(service.commands.length, 1, "a script inside the sandbox could be skipped by the agent's own profile");
  });
});

describe("SandboxShell.customizationLook", () => {
  const lookOf = (...parts: string[]) => ({ ok: true as const, value: { ...finished, output: parts.join("\n") + "\n" } });

  it("is one command of the runner's own shell: the processes, the folders below the worktree and in the run's git dir, the processes again", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call());
    service.answers.push(() => lookOf("#PROCESSES", "#FOLDERS", `${WORKTREE}/web/.claude`, `${WORKTREE}/api/.agents`, "#PROCESSES"));

    const look = await shell.customizationLook();
    const sent = service.commands.at(-1);

    assert.deepEqual(look, { folders: [`${WORKTREE}/web/.claude`, `${WORKTREE}/api/.agents`], processes: [] });
    assert.equal(sent?.command, customizationLookCommand(WORKTREE, worktree.runRepo ?? null));
    assert.equal(sent?.plain, true, "the runner's own look reads no profile of the agent's");
    assert.equal(service.commands.filter((entry) => entry.command.includes("find ")).length, 1, "one command, not one for the processes and one for the folders");
  });

  it("compares the nested folders with the start commit of the run when the mounted worktree has one", async () => {
    const service = new FakeService();
    const started = { ...worktree, startCommit: "0123456789abcdef0123456789abcdef01234567" };
    const { shell } = shellFor(service, { current: started });
    const start: StartCommit = { commit: started.startCommit, objectsDir: started.objectsDir ?? "" };

    await shell.run(call());
    service.answers.push(() => lookOf("#PROCESSES", "#FOLDERS", "#PROCESSES"));
    await shell.customizationLook();

    const sent = service.commands.at(-1)?.command;

    assert.equal(sent, customizationLookCommand(WORKTREE, worktree.runRepo ?? null, start));
    assert.ok(sent?.includes(`git ls-tree -r -z --full-tree ${started.startCommit}`), "the look reads the start commit's tree");
    assert.notEqual(sent, customizationLookCommand(WORKTREE, worktree.runRepo ?? null));
  });

  it("looks again at every call and remembers nothing: a folder a delayed process wrote after an empty look shows at the next", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call());
    service.answers.push(() => lookOf("#PROCESSES", "#FOLDERS", "#PROCESSES"));

    assert.deepEqual((await shell.customizationLook()).folders, []);

    service.answers.push(() => lookOf("#PROCESSES", "#FOLDERS", `${WORKTREE}/late/.claude`, "#PROCESSES"));

    assert.deepEqual((await shell.customizationLook()).folders, [`${WORKTREE}/late/.claude`]);
    assert.equal(service.commands.filter((entry) => entry.command.includes("find ")).length, 2);
  });

  it("reports a process either listing saw, so a writer that was alive during the folder search and gone by the end is still seen", async () => {
    const service = new FakeService();
    const { shell } = shellFor(service);

    await shell.run(call());
    service.answers.push(() => lookOf("#PROCESSES", "412 sh -c sleep 3; mkdir -p late/.claude", "#FOLDERS", "#PROCESSES"));

    assert.deepEqual((await shell.customizationLook()).processes, ["412 sh -c sleep 3; mkdir -p late/.claude"]);

    service.answers.push(() => lookOf("#PROCESSES", "#FOLDERS", "#PROCESSES", "413 sh hop.sh"));

    assert.deepEqual((await shell.customizationLook()).processes, ["413 sh hop.sh"]);
  });

  it("leaves the processes out while a shell call is in flight, the folders never", async () => {
    const service = new FakeService();
    const { shell, handle } = shellFor(service);
    let during: Awaited<ReturnType<SandboxShell["customizationLook"]>> | null = null;

    await shell.run(call());
    service.answers.push(() => lookOf("#PROCESSES", "412 sh -c sleep 3", "#FOLDERS", `${WORKTREE}/web/.claude`, "#PROCESSES"));
    await handle.calls.track(60_000, async () => { during = await shell.customizationLook(); });

    assert.deepEqual(during, { folders: [`${WORKTREE}/web/.claude`], processes: [] });

    service.answers.push(() => lookOf("#PROCESSES", "412 sh -c sleep 3", "#FOLDERS", "#PROCESSES"));

    assert.deepEqual((await shell.customizationLook()).processes, ["412 sh -c sleep 3"]);
  });

  it("counts the commands of the run as in flight while they run: the shell's, and no longer once they end", async () => {
    const service = new FakeService();
    const { shell, handle } = shellFor(service);
    let release: () => void = () => undefined;

    service.gate = new Promise<void>((resolve) => { release = resolve; });

    const running = shell.run(call({ callId: "toolu_02" }));

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(handle.calls.isBusy(), true);

    release();
    await running;

    assert.equal(handle.calls.isBusy(), false);
  });

  it("has nothing to look at in a sandbox without the worktree, and throws when the look fails or answers badly", async () => {
    const bare = shellFor(new FakeService(), { current: null });

    await bare.shell.run(call());

    assert.deepEqual(await bare.shell.customizationLook(), { folders: [], processes: [] });

    const silent = new FakeService();
    const { shell: other } = shellFor(silent);

    await other.run(call());
    silent.answers.push(() => ({ ok: false, message: "the sandbox does not answer", failure: "failed" }));
    await assert.rejects(other.customizationLook(), /does not answer/);

    silent.answers.push(() => ({ ok: true, value: { ...finished, exitCode: 3, output: "" } }));
    await assert.rejects(other.customizationLook(), /failed \(exit 3\)/);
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
