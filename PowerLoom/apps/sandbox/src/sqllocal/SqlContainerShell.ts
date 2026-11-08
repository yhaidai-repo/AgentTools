import { PassThrough, type Duplex } from "node:stream";
import type Docker from "dockerode";
import type { ExecResult } from "../models/ExecResult";
import type { ShellOptions } from "./models/ShellOptions";

// Runs processes in a Local SQL container through the Docker API's exec, as the container's own user unless told
// otherwise (the sandbox's ContainerExec always runs as the sandbox user, which an SQL Server container doesn't have).
export class SqlContainerShell {
  constructor(private readonly docker: Docker) {}

  /** Runs `argv` to its end and collects its output; stdout and stderr stay apart. */
  async run(container: string, argv: string[], options: ShellOptions): Promise<ExecResult> {
    const exec = await this.docker.getContainer(container).exec({ Cmd: argv, User: options.user, Env: options.env, AttachStdout: true, AttachStderr: true, AttachStdin: options.stdin !== undefined, Tty: false });
    const stream = await exec.start({ hijack: true, stdin: options.stdin !== undefined });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];

    this.docker.modem.demuxStream(stream, collector(stdout), collector(stderr));
    sendStdin(stream, options.stdin);
    await ended(stream, options.deadlineMs);

    const inspected = await exec.inspect();

    return { exitCode: inspected.ExitCode ?? -1, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString("utf8") };
  }
}

function collector(chunks: Buffer[]): PassThrough {
  const target = new PassThrough();

  target.on("data", (chunk: Buffer) => chunks.push(chunk));

  return target;
}

// Closing our side of the stream is the process's end of input.
function sendStdin(stream: Duplex, stdin: ShellOptions["stdin"]): void {
  if (stdin === undefined) {
    return;
  }

  if (Buffer.isBuffer(stdin)) {
    stream.end(stdin);

    return;
  }

  stdin.pipe(stream);
}

function ended(stream: Duplex, deadlineMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => stream.destroy(new Error(`the process didn't end within ${deadlineMs} ms`)), deadlineMs);
    const finish = (error?: Error) => {
      clearTimeout(deadline);

      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    stream.once("end", () => finish());
    stream.once("close", () => finish());
    stream.once("error", finish);
  });
}
