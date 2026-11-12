import { join } from "node:path/posix";
import { readWorktreeText } from "@agenttools/runtime";
import type { PlanningFolder } from "./models/PlanningFolder";
import type { PlanningInspector } from "./PlanningInspector";

const PLANNING = ".planning";

// The .planning/ folder of the run's worktree. `planning inspect` runs in the worktree itself (it has its own .planning/, so
// gsd-tools never remaps to the main checkout), by the `inspector`: the run's sandbox, as the tool is a file of the worktree that a
// run's shell can reach. The files are read by the runner without following links (a run can leave one anywhere in its worktree).
export class WorktreePlanningFolder implements PlanningFolder {
  constructor(private readonly worktree: string, private readonly inspector: PlanningInspector) {}

  inspect(): Promise<unknown> {
    return this.inspector(this.worktree);
  }

  read(path: string): Promise<string | null> {
    return readWorktreeText(this.worktree, join(PLANNING, path));
  }
}
