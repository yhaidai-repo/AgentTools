import type { RunView } from "./views";

/** "2 runs", "1 live session" or both: how many runs a node's own task had and how many live sessions sit on it. */
export function runCountWords(nodeRuns: readonly RunView[]): string {
  const sessions = nodeRuns.filter((run) => run.isLiveSession).length;
  const own = nodeRuns.length - sessions;

  return [own > 0 ? countWords(own, "run") : null, sessions > 0 ? countWords(sessions, "live session") : null].filter(Boolean).join(" · ");
}

/** "1 live session" or "N live sessions"; empty without any. */
export function liveSessionWords(nodeRuns: readonly RunView[]): string {
  const sessions = nodeRuns.filter((run) => run.isLiveSession).length;

  return sessions > 0 ? countWords(sessions, "live session") : "";
}

export function hasLiveSession(nodeRuns: readonly RunView[]): boolean {
  return nodeRuns.some((run) => run.isLiveSession);
}

function countWords(count: number, noun: string): string {
  return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}
