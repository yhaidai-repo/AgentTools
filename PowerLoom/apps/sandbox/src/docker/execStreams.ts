import { pipeline, type Duplex, type Readable } from "node:stream";
import type Docker from "dockerode";

const EXIT_POLL_MS = 25;
const EXIT_WAIT_MS = 5_000;

// The stream of a process that prints nothing can end before the process has (Docker Desktop on Windows): the exit code is read once Docker says it stopped.
export async function exitCodeOf(exec: Docker.Exec): Promise<number> {
  let inspected = await exec.inspect();

  for (let waited = 0; inspected.Running && waited < EXIT_WAIT_MS; waited += EXIT_POLL_MS) {
    await new Promise((resolve) => setTimeout(resolve, EXIT_POLL_MS));
    inspected = await exec.inspect();
  }

  return inspected.ExitCode ?? -1;
}

// Closing our side of the stream is the process's end of input. A source that fails or is aborted destroys the stream,
// so the process doesn't wait for input that never comes until the deadline.
export function sendStdin(stream: Duplex, stdin: Readable | Buffer | undefined): void {
  if (stdin === undefined) {
    return;
  }

  if (Buffer.isBuffer(stdin)) {
    stream.end(stdin);

    return;
  }

  pipeline(stdin, stream, () => undefined);
}

export function ended(stream: Duplex, deadlineMs: number): Promise<void> {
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
