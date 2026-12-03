import type { InstallChoice, ReleaseNoteSection, ReplacedEdit } from "@powerloom/core";

// What the corner update popup shows. `restarting`: PowerLoom stopped answering while this page watched an update;
// `unreachable`: it has stayed away for long. `updated` lists the user's edits the deploy replaced, until "Got it". `check-failing`: the updater's checks have failed for a while.
export type UpdateNotice =
  | { kind: "hidden" }
  | { kind: "available"; latestCommit: string | null; latestVersion: string | null; releaseNotes: ReleaseNoteSection[]; newChoices: InstallChoice[] }
  | { kind: "requested"; checkedAt: string | null; checkProblem: string | null }
  | { kind: "updating"; runsInProgress: number }
  | { kind: "restarting" }
  | { kind: "unreachable" }
  | { kind: "updated"; message: string | null; replacedEdits: ReplacedEdit[] }
  | { kind: "failed"; message: string | null; newChoices: InstallChoice[] }
  | { kind: "check-failing"; problem: string; since: string };
