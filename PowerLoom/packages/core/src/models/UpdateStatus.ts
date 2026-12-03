import type { InstallChoice } from "./InstallChoice";
import type { ReleaseNoteSection } from "./ReleaseNoteSection";
import type { ReplacedEdit } from "./ReplacedEdit";
import type { UpdatePhase } from "./UpdatePhase";

// The API's GET /api/update, what the update popup shows. `checkedAt` is null until the host's updater has reported once;
// `checkProblem`: why its checks fail, since `checkProblemSince`; `runsInProgress`: the agent runs an update waits for;
// `replacedEdits`: the user's edits a deploy replaced, until they dismiss them; `newChoices`: the apps and options the release
// offers that this install was never asked about, which the popup lists beside Update; `latestVersion`: the offered release's
// version (e.g. 2026.12.3), null when the release has none.
export interface UpdateStatus {
  available: boolean;
  branch: string | null;
  currentCommit: string | null;
  latestCommit: string | null;
  commitsBehind: number;
  releaseNotes: ReleaseNoteSection[];
  checkedAt: string | null;
  checkProblem: string | null;
  checkProblemSince: string | null;
  phase: UpdatePhase;
  message: string | null;
  phaseChangedAt: string | null;
  runsInProgress: number;
  replacedEdits: ReplacedEdit[];
  newChoices: InstallChoice[];
  latestVersion: string | null;
}
