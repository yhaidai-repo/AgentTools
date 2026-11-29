import type { components } from "@powerloom/client";

type ReleaseChange = components["schemas"]["ReleaseChange"];

// What the corner update popup shows. `restarting`: PowerLoom stopped answering while this page watched an update;
// `unreachable`: it has stayed away for long. `check-failing`: the updater's checks have failed for a while.
export type UpdateNotice =
  | { kind: "hidden" }
  | { kind: "available"; commitsBehind: number; changes: ReleaseChange[] }
  | { kind: "requested"; checkedAt: string | null; checkProblem: string | null }
  | { kind: "updating"; runsInProgress: number }
  | { kind: "restarting" }
  | { kind: "unreachable" }
  | { kind: "updated"; message: string | null }
  | { kind: "failed"; message: string | null }
  | { kind: "check-failing"; problem: string; since: string };
