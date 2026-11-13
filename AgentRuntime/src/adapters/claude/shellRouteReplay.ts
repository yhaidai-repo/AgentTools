import { join } from "node:path";
import type { ShellRouted } from "../../models/ShellRouted";
import { shellQuote } from "../../shell/shellQuote";
import { replayFolder, writeReplayFile } from "./replayFolder";

const MAX_EXIT_CODE = 255;

// A routed command reaches the agent as an ordinary shell result: its call runs a command that prints the routed output
// from a file, removes the file and exits with the routed exit code, so the result has the shell tool's own shape.
export function replayCommand(callId: string, routed: ShellRouted): string {
  const file = join(replayFolder(), `${callId.replace(/[^\w-]+/g, "_")}.txt`).replace(/\\/g, "/");

  // Only the user the CLI runs as can read it, and so remove it with the replay's `rm`.
  writeReplayFile(file, routed.output);

  return `cat -- ${shellQuote(file)}; rm -f -- ${shellQuote(file)}; ${changeFolder(routed.folder)}exit ${exitCodeOf(routed.exitCode)}`;
}

// The shell tool keeps its folder from one call to the next; the host's command ended in `folder`, so the replay ends there too.
function changeFolder(folder: string | undefined): string {
  return folder ? `cd -- ${shellQuote(folder)} 2>/dev/null; ` : "";
}

// A shell exit code is 0 to 255; anything else (a killed process) is a plain failure.
function exitCodeOf(code: number): number {
  return Number.isInteger(code) && code >= 0 && code <= MAX_EXIT_CODE ? code : 1;
}
