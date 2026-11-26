import type { DenoRuntime } from "./models/DenoRuntime.ts";

// A pipe that takes nothing this often in a row is broken; without a bound the script would spin until its time limit.
const MAX_EMPTY_WRITES = 1000;

// Synchronous, so a console.log of the script can't land in the middle of a long message.
export function writeLine(line: string, stdout: DenoRuntime["stdout"]): void {
  let unwritten = new TextEncoder().encode(`${line}\n`);
  let emptyWrites = 0;

  while (unwritten.length > 0 && emptyWrites < MAX_EMPTY_WRITES) {
    const written = stdout.writeSync(unwritten);

    emptyWrites = written === 0 ? emptyWrites + 1 : 0;
    unwritten = unwritten.subarray(written);
  }

  if (unwritten.length > 0) {
    throw new Error("PowerLoom no longer takes the action's output.");
  }
}
