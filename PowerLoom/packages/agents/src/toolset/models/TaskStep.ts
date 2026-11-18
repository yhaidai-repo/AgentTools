import type { RunOutput } from "../../outputs/models/RunOutput";

// The step that writes a run's created tasks, handed to a writer that saves with them (KI-017): the writer sends `outputs` first in its own
// step, so a save that fails takes the tasks back, and says with `committed` which ids PowerLoom gave them. A writer that doesn't (the
// run was stopped early and saves nothing) leaves it to the toolset, which sends the tasks alone.
export interface TaskStep {
  outputs: RunOutput[];
  committed(ids: string[]): void;
}
