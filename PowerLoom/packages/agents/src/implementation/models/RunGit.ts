import type { GitHistoryReader } from "@agenttools/runtime";

/** `git <args>` read in the run's own git dir (it holds the run's commits, which the runner's git does not see until the run's branch is handed over);
 *  answers the output. Read-only history questions: log, diff, rev-parse. */
export type RunGit = GitHistoryReader;
