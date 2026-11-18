import type { CommandOutcome } from "./models/CommandOutcome";

// Every line that has the shape of a finding: `(12)` or `(12,3)` or `:12` or `:12:3`, then `warning` or `error`.
const DIAGNOSTIC_FILTER = "(\\([0-9]+(,[0-9]+)*\\)|:[0-9]+(:[0-9]+)?): *(warning|error)";
const EXIT_MARKER = "@@powerloom-check-exit ";
const MAX_DIAGNOSTIC_LINES = 5000;
const MAX_LINE_CHARS = 800;
const TAIL_LINES = 15;
const TAIL_LINE_CHARS = 300;

/**
 * A check's line wrapped for the sandbox: its output goes to a log (a long build log is cut in the middle by the service, which would lose findings), then only the lines
 * that look like findings are printed, then the exit code and the end of the log. `line` is one command, or `cd <folder> && <command>`, with its files already quoted.
 */
export function inSandboxLine(line: string): string {
  const log = '"$log"';

  return [
    `log=$(mktemp)`,
    `( ${line} ) >${log} 2>&1`,
    `code=$?`,
    `grep -iE -- '${DIAGNOSTIC_FILTER}' ${log} | cut -c1-${MAX_LINE_CHARS} | head -n ${MAX_DIAGNOSTIC_LINES}`,
    `echo "${EXIT_MARKER}$code"`,
    `tail -n ${TAIL_LINES} ${log} | cut -c1-${TAIL_LINE_CHARS}`,
    `rm -f ${log}`,
  ].join("; ");
}

/** What the wrapped line printed: the finding-shaped lines, the exit code and the log's tail. A command killed by the timeout never printed its marker. */
export function outcomeOfOutput(output: string, exitCode: number | null, timedOut: boolean, truncated: boolean): CommandOutcome {
  const lines = output.split(/\r?\n/);
  const marker = lines.findIndex((line) => line.startsWith(EXIT_MARKER));

  if (marker < 0) {
    return { exitCode: timedOut ? null : exitCode, timedOut, truncated, diagnostics: lines.filter((line) => line.length > 0), tail: lines.slice(-TAIL_LINES).join("\n") };
  }

  const code = Number(lines[marker].slice(EXIT_MARKER.length));

  return { exitCode: Number.isInteger(code) ? code : exitCode, timedOut, truncated, diagnostics: lines.slice(0, marker).filter((line) => line.length > 0), tail: lines.slice(marker + 1).join("\n").trim() };
}
