import { PassThrough, type Duplex, type Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type Docker from "dockerode";
import type { ExecOptions } from "../models/ExecOptions";
import type { ExecResult } from "../models/ExecResult";
import type { TtyProcess } from "../models/TtyProcess";
import { CappedOutput } from "./CappedOutput";
import { DOCKER_CALL_MS, withinDeadline } from "./dockerDeadline";
import { SANDBOX_USER } from "./sandboxContainerOptions";
import { ended, exitCodeOf, sendStdin } from "./execStreams";

// Runs processes in one sandbox container as its user (never root), through the Docker API's exec.
export class ContainerExec {
  constructor(
    private readonly docker: Docker,
    private readonly containerId: string,
  ) {}

  /** Runs `argv` to its end and collects its output; stdout and stderr stay apart. */
  async run(argv: string[], options: ExecOptions): Promise<ExecResult> {
    const { exec, stream } = await this.started({ Cmd: argv, User: SANDBOX_USER, WorkingDir: options.cwd, Env: options.env, AttachStdout: true, AttachStderr: true, AttachStdin: options.stdin !== undefined, Tty: false });
    const stdout = new CappedOutput(options.maxBytes);
    const stderr = new CappedOutput(options.maxBytes);

    this.docker.modem.demuxStream(stream, collector(stdout, options.onStdout), collector(stderr));
    sendStdin(stream, options.stdin);
    await ended(stream, options.deadlineMs);

    return { exitCode: await exitCodeOf(exec), stdout: stdout.toBuffer(), stderr: stderr.toBuffer().toString("utf8") };
  }

  /** Runs `argv` and writes its stdout into `sink` as it comes, no faster than the sink takes it (the caller ends the sink); its stderr is dropped.
   *  A sink that closes before the end stops the process's stream and ends the call quietly: nobody is left to read. */
  async streamTo(argv: string[], sink: Writable, deadlineMs: number): Promise<void> {
    const { stream } = await this.started({ Cmd: argv, User: SANDBOX_USER, AttachStdout: true, AttachStderr: true, AttachStdin: false, Tty: false });

    if (sink.destroyed) {
      stream.destroy();

      return;
    }

    const stdout = new PassThrough();
    const stopForClosedSink = () => stream.destroy();

    this.docker.modem.demuxStream(stream, stdout, new PassThrough().resume());
    pauseWhileFull(stream, stdout);
    endWhenDone(stream, stdout);
    sink.once("close", stopForClosedSink);

    try {
      await Promise.all([ended(stream, deadlineMs), pipeline(stdout, sink, { end: false })]);
    } catch (error) {
      if (!sink.destroyed) {
        throw error;
      }
    } finally {
      sink.off("close", stopForClosedSink);
      stdout.destroy();
    }
  }

  /** Starts `argv` in a terminal and hands back its stream: what it prints, and its stdin. */
  async startTty(argv: string[], cwd: string, env: Record<string, string> = {}): Promise<TtyProcess> {
    const variables = ["TERM=dumb", ...Object.entries(env).map(([name, value]) => `${name}=${value}`)];
    const exec = await this.container().exec({ Cmd: argv, User: SANDBOX_USER, WorkingDir: cwd, AttachStdout: true, AttachStderr: true, AttachStdin: true, Tty: true, Env: variables });
    const stream = await exec.start({ hijack: true, stdin: true, Tty: true });

    return { stream, exitCode: async () => (await exec.inspect()).ExitCode ?? null };
  }

  private async started(options: Docker.ExecCreateOptions): Promise<{ exec: Docker.Exec; stream: Duplex }> {
    const exec = await withinDeadline(this.container().exec(options), DOCKER_CALL_MS, "creating the exec");
    const stream = await withinDeadline(exec.start({ hijack: true, stdin: options.AttachStdin === true }), DOCKER_CALL_MS, "starting the exec");

    return { exec, stream };
  }

  private container(): Docker.Container {
    return this.docker.getContainer(this.containerId);
  }
}

function collector(output: CappedOutput, onChunk?: (chunk: Buffer) => void): PassThrough {
  const target = new PassThrough();

  target.on("data", (chunk: Buffer) => {
    output.add(chunk);
    onChunk?.(chunk);
  });

  return target;
}

// Docker's demuxer writes into its target whatever the target says: the process's stream waits while the target's buffer is full.
function pauseWhileFull(source: Readable, target: Writable): void {
  source.on("data", () => {
    if (target.writableNeedDrain) {
      source.pause();
      target.once("drain", () => source.resume());
    }
  });
}

function endWhenDone(source: Readable, target: Writable): void {
  source.once("end", () => target.end());
  source.once("close", () => target.end());
}
