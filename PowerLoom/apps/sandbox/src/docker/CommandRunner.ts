import { posix } from "node:path";
import { WORKSPACE, type BackgroundRequest, type BackgroundStarted, type CommandRequest, type CommandResult, type SessionOutput, type SessionStartRequest, type StdinRequest } from "@powerloom/sandbox";
import { workspacePath } from "../files/workspacePath";
import type { Outcome } from "../models/Outcome";
import type { TtyProcess } from "../models/TtyProcess";
import type { ExecSession } from "../sessions/ExecSession";
import type { SessionRegistry } from "../sessions/SessionRegistry";
import { cutOutput } from "../sessions/cutOutput";
import { BACKGROUND_SCRIPT, CALL_SCRIPT, KILL_GROUP_SCRIPT, LOGIN_SHELL_FLAGS, MAX_COMMAND_CHARS, OUTPUT_DIR, PLAIN_SHELL_FLAGS, withFolderReport } from "./commandScripts";
import type { ContainerExec } from "./ContainerExec";
import { DiskGuard } from "./DiskGuard";
import type { DiskWatch } from "./DiskWatch";
import { deadlineAfter, underTimeout } from "./execDeadlines";

// `timeout` exits 124 on its signal, 137 when it had to SIGKILL.
const TIMED_OUT_CODES = new Set([124, 137]);
const KILL_DEADLINE_MS = 15_000;
// A background process gets this long between the polite signal and the sure one.
const STOP_GRACE_SECONDS = 2;
// What may still be written to a session over the cap: a control character (the end of the process), never new work.
const CONTROL_ONLY = /^[\x00-\x1f]+$/;

// The sandbox's commands: one-shot ones that run to their end (run_command, the agents' shell), background ones that keep
// running after the call, and sessions in a terminal that keep running between calls (exec_command, write_stdin).
export class CommandRunner {
  private count = 0;
  // The process-group file of each call that is running, by the caller's name for it (the file's own name for a call with none): what cancel and the disk guard kill.
  private readonly running = new Map<string, string>();
  // … and of each background process, by its session.
  private readonly background = new Map<string, string>();
  private readonly guard: DiskGuard;

  constructor(
    private readonly exec: ContainerExec,
    private readonly disk: DiskWatch,
    private readonly sessions: SessionRegistry,
    private readonly maxCommandMs: number,
    private readonly roots: readonly string[] = [WORKSPACE],
    private readonly worktreeRoot: string | null = null,
    stopSandbox: (reason: string) => Promise<void>,
    guardEveryMs?: number,
  ) {
    this.guard = new DiskGuard(disk, stopSandbox, guardEveryMs);
  }

  /** The sandbox is being removed: a container in the middle of its removal cannot be measured, and that is no reason to stop it. */
  suspendWatching(): void {
    this.guard.unwatch();
  }

  /** The removal did not happen: the sandbox is watched again. */
  resumeWatching(): void {
    this.guard.resume();
  }

  async run(request: CommandRequest): Promise<Outcome<CommandResult>> {
    const cwd = await this.workingFolder(request.cwd);

    if (!cwd.ok) {
      return cwd;
    }

    return { ok: true, value: await this.runIn(cwd.value, request) };
  }

  /** Kills the process group of the call named `callId`; false when none runs under that name. */
  async cancel(callId: string): Promise<boolean> {
    const pgidFile = this.running.get(callId);

    if (pgidFile === undefined) {
      return false;
    }

    await this.killGroup(pgidFile, "KILL");

    return true;
  }

  async startSession(request: SessionStartRequest): Promise<Outcome<SessionOutput>> {
    const cwd = await this.workingFolder(request.cwd, true);

    if (!cwd.ok) {
      return cwd;
    }

    const slot = this.sessions.reserve();

    if (!slot.ok) {
      return slot;
    }

    const session = await this.openSession(request.command, () => this.exec.startTty(["bash", "-lc", request.command], cwd.value));

    this.guard.watch();

    return this.readSession(session.id, request.yieldMs, request.maxChars);
  }

  /** A process that outlives the call, in a terminal of its own; read it with writeStdin (empty chars), stop it with stopBackground. */
  async startBackground(request: BackgroundRequest): Promise<Outcome<BackgroundStarted>> {
    const cwd = await this.workingFolder(request.cwd, true);

    if (!cwd.ok) {
      return cwd;
    }

    const slot = this.sessions.reserve();

    if (!slot.ok) {
      return slot;
    }

    const number = ++this.count;
    const outputFile = posix.join(OUTPUT_DIR, `bg-${number}.log`);
    const pgidFile = posix.join(OUTPUT_DIR, `bg-${number}.pgid`);
    const session = await this.openSession(request.command, () => this.exec.startTty(["bash", "-c", BACKGROUND_SCRIPT, "bash", request.command, outputFile, pgidFile, this.worktreeRoot ?? ""], cwd.value, request.env));

    this.guard.watch();
    this.background.set(session.id, pgidFile);

    const output = await this.readSession(session.id, request.yieldMs, request.maxChars);

    return output.ok ? { ok: true, value: { ...output.value, outputFile, pgidFile } } : output;
  }

  /** Ends a background process and what it started; the answer is its last output. */
  async stopBackground(sessionId: string): Promise<Outcome<SessionOutput>> {
    const pgidFile = this.background.get(sessionId);

    if (pgidFile === undefined) {
      return { ok: false, reason: `No background process ${sessionId}: it ended and was read, or it was never started with a background call.` };
    }

    await this.killGroup(pgidFile, "TERM", STOP_GRACE_SECONDS);
    this.background.delete(sessionId);

    return this.readSession(sessionId, 1_000, MAX_COMMAND_CHARS);
  }

  async writeStdin(sessionId: string, request: StdinRequest): Promise<Outcome<SessionOutput>> {
    const session = this.sessions.find(sessionId);

    if (!session.ok) {
      return session;
    }

    const room = request.chars.length > 0 && !CONTROL_ONLY.test(request.chars) ? await this.disk.checkNow() : { ok: true as const, value: null };

    if (!room.ok) {
      return room;
    }

    session.value.write(request.chars);

    return this.readSession(sessionId, request.yieldMs, request.maxChars);
  }

  closeSessions(): void {
    this.sessions.closeAll();
    this.background.clear();
  }

  // Fills the slot `reserve` took; a terminal that doesn't open gives it back.
  private async openSession(command: string, start: () => Promise<TtyProcess>): Promise<ExecSession> {
    try {
      return this.sessions.add(command, await start());
    } catch (error) {
      this.sessions.release();

      throw error;
    }
  }

  // Where a command runs, as long as the workspace is under its disk cap: measured now for a process that keeps running (a session, a background one), when due for a one-shot call.
  private async workingFolder(cwd: string | undefined, measureNow = false): Promise<Outcome<string>> {
    const folder = workspacePath(cwd ?? WORKSPACE, this.roots);

    if (!folder.ok) {
      return folder;
    }

    const room = measureNow ? await this.disk.checkNow() : await this.disk.check();

    return room.ok ? folder : room;
  }

  private async runIn(cwd: string, request: CommandRequest): Promise<CommandResult> {
    const timeoutMs = Math.min(request.timeoutMs, this.maxCommandMs);
    const number = ++this.count;
    const outputFile = posix.join(OUTPUT_DIR, `${number}.log`);
    const pgidFile = posix.join(OUTPUT_DIR, `${number}.pgid`);
    const folderFile = posix.join(OUTPUT_DIR, `${number}.folder`);
    const script = ["bash", "-c", CALL_SCRIPT, "bash", withFolderReport(request.command, folderFile), outputFile, pgidFile, folderFile, this.worktreeRoot ?? "", request.plain === true ? PLAIN_SHELL_FLAGS : LOGIN_SHELL_FLAGS];
    const key = request.callId ?? pgidFile;

    this.running.set(key, pgidFile);

    try {
      this.guard.watch();

      return await this.execute(script, cwd, request, timeoutMs, outputFile);
    } finally {
      this.running.delete(key);
    }
  }

  // A call that was cut off because the guard stopped the sandbox ends with the reason, not with an error about a container that is gone.
  private async execute(script: string[], cwd: string, request: CommandRequest, timeoutMs: number, outputFile: string): Promise<CommandResult> {
    const started = Date.now();

    try {
      const result = await this.exec.run(underTimeout(script, timeoutMs), { cwd, env: envOf(request.env), deadlineMs: deadlineAfter(timeoutMs) });

      return this.stoppedNote(started, resultOf(result, started, timeoutMs, outputFile));
    } catch (error) {
      if (!this.guard.stoppedSince(started)) {
        throw error;
      }

      return this.stoppedNote(started, { exitCode: null, output: "", truncated: false, timedOut: false, durationMs: Date.now() - started, outputFile });
    }
  }

  private stoppedNote(started: number, answer: CommandResult): CommandResult {
    return this.guard.stoppedSince(started) ? { ...answer, output: `${answer.output}\n[The sandbox was stopped and removed: ${this.guard.stopReason}; everything in it is gone. Open a new one with sandbox_open.]` } : answer;
  }

  // The polite signal first when asked, then the sure one: a process that ignores it is gone after the grace.
  private async killGroup(pgidFile: string, signal: "TERM" | "KILL", graceSeconds = 0): Promise<void> {
    await this.exec.run(["bash", "-c", KILL_GROUP_SCRIPT, "bash", pgidFile, signal], { deadlineMs: KILL_DEADLINE_MS });

    if (graceSeconds > 0) {
      await this.exec.run(["bash", "-c", `sleep ${graceSeconds}; ${KILL_GROUP_SCRIPT}`, "bash", pgidFile, "KILL"], { deadlineMs: KILL_DEADLINE_MS });
    }
  }

  private async readSession(sessionId: string, yieldMs: number, maxChars: number): Promise<Outcome<SessionOutput>> {
    const session = this.sessions.find(sessionId);

    if (!session.ok) {
      return session;
    }

    const output = await session.value.read(yieldMs, maxChars);

    this.sessions.forgetIfEnded(session.value);

    return { ok: true, value: output };
  }
}

// The call's reply: the (already cut) output on stdout; on stderr the folder the command ended in and the output's full size.
function resultOf(result: { exitCode: number; stdout: Buffer; stderr: string }, started: number, timeoutMs: number, outputFile: string): CommandResult {
  const timedOut = TIMED_OUT_CODES.has(result.exitCode) && Date.now() - started >= timeoutMs;
  const [folder, size] = result.stderr.trimEnd().split("\n").slice(-2);
  const output = cutOutput(result.stdout.toString("utf8"), MAX_COMMAND_CHARS + 200, "");

  return {
    exitCode: timedOut ? null : result.exitCode,
    output: output.text,
    truncated: Number(size) > MAX_COMMAND_CHARS,
    timedOut,
    durationMs: Date.now() - started,
    outputFile,
    ...(folder ? { folder } : {}),
  };
}

function envOf(env: Record<string, string> | undefined): string[] | undefined {
  return env ? Object.entries(env).map(([name, value]) => `${name}=${value}`) : undefined;
}
