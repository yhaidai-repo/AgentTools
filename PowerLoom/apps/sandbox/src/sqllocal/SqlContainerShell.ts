import { PassThrough } from "node:stream";
import type Docker from "dockerode";
import { ended, exitCodeOf, sendStdin } from "../docker/execStreams";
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

    return { exitCode: await exitCodeOf(exec), stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString("utf8") };
  }
}

function collector(chunks: Buffer[]): PassThrough {
  const target = new PassThrough();

  target.on("data", (chunk: Buffer) => chunks.push(chunk));

  return target;
}
