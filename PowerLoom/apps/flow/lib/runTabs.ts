import type { ResultSet } from "@powerloom/core/src/models/ResultSet";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import { versionKey } from "@powerloom/core/src/results/resultLinks";
import type { RunView } from "./views";

// The first version the run wrote, looking through the sets in their order; none when it wrote nothing.
export function versionOfRun(sets: readonly ResultSet[], runId: number): ResultVersion | undefined {
  return sets.flatMap((set) => set.versions).find((version) => version.runId === runId);
}

// The run whose result is shown: the one that wrote the version `?v=` names, else the newest.
export function selectedRun(runs: readonly RunView[], sets: readonly ResultSet[], chosen: string | undefined): RunView {
  const named = sets.flatMap((set) => set.versions).find((version) => versionKey(version) === chosen);

  return runs.find((run) => run.runId === named?.runId) ?? runs[runs.length - 1];
}

// True when every version of every set was written by one of the runs, so the run tabs already pick between them.
export function areAllRunVersions(runs: readonly RunView[], sets: readonly ResultSet[]): boolean {
  const runIds = new Set(runs.map((run) => run.runId));

  return sets.every((set) => set.versions.every((version) => version.runId !== null && runIds.has(version.runId)));
}
