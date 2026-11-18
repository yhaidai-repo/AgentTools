import type { CommandOutcome } from "./models/CommandOutcome";

// Every line that has the shape of a finding: `(12)` or `(12,3)` or `:12` or `:12:3`, then `warning` or `error`.
const DIAGNOSTIC_FILTER = "(\\([0-9]+(,[0-9]+)*\\)|:[0-9]+(:[0-9]+)?): *(warning|error)";
const DEFAULT_MARKER = "@@powerloom-check-exit";
export const MAX_DIAGNOSTIC_LINES = 5000;
const MAX_LINE_CHARS = 800;
const TAIL_LINES = 15;
const TAIL_LINE_CHARS = 300;

/**
 * A check's line wrapped for the sandbox: its output goes to a log (a long build log is cut in the middle by the service, which would lose findings), then only the lines
 * that look like findings are printed, each once (MSBuild prints every warning two or three times, which would fill the cap with copies), then the exit code and the end of
 * the log. `line` is one command, or `cd <folder> && <command>`, with its files already quoted. `marker` is a word the command's own output cannot know, so it can't forge the exit code.
 */
export function inSandboxLine(line: string, marker = DEFAULT_MARKER): string {
  const log = '"$log"';

  return [
    `log=$(mktemp)`,
    `( ${line} ) >${log} 2>&1`,
    `code=$?`,
    `grep -iE -- '${DIAGNOSTIC_FILTER}' ${log} | cut -c1-${MAX_LINE_CHARS} | awk '!seen[$0]++' | head -n ${MAX_DIAGNOSTIC_LINES + 1}`,
    `echo "${marker} $code"`,
    `tail -n ${TAIL_LINES} ${log} | cut -c1-${TAIL_LINE_CHARS}`,
    `rm -f ${log}`,
  ].join("; ");
}

/** What the wrapped line printed: the finding-shaped lines, the exit code and the log's tail. A command killed by the timeout never printed its marker. More distinct finding-shaped lines than the cap is a cut output. */
export function outcomeOfOutput(output: string, exitCode: number | null, timedOut: boolean, truncated: boolean, marker = DEFAULT_MARKER): CommandOutcome {
  const lines = output.split(/\r?\n/);
  const markerAt = lines.findIndex((line) => line.startsWith(`${marker} `));

  if (markerAt < 0) {
    return cutAtCap({ exitCode: timedOut ? null : exitCode, timedOut, truncated, diagnostics: lines.filter((line) => line.length > 0), tail: lines.slice(-TAIL_LINES).join("\n") });
  }

  const code = Number(lines[markerAt].slice(marker.length + 1));

  return cutAtCap({ exitCode: Number.isInteger(code) ? code : exitCode, timedOut, truncated, diagnostics: lines.slice(0, markerAt).filter((line) => line.length > 0), tail: lines.slice(markerAt + 1).join("\n").trim() });
}

function cutAtCap(outcome: CommandOutcome): CommandOutcome {
  const isCut = outcome.diagnostics.length > MAX_DIAGNOSTIC_LINES;

  return { ...outcome, truncated: outcome.truncated || isCut, diagnostics: outcome.diagnostics.slice(0, MAX_DIAGNOSTIC_LINES) };
}
