import type { CodexThreadReport } from "./CodexThreadReport";
import type { SpawnedRollout } from "./SpawnedRollout";

// A Codex sub-agent whose session is open, with what its rollout told at the last read.
export interface OpenCodexSubSession {
  spawned: SpawnedRollout;
  report: CodexThreadReport;
}
