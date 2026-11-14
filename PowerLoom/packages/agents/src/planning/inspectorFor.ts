import type { AgentDeps } from "../models/AgentDeps";
import { sandboxPlanningInspector } from "../sandbox/sandboxPlanningInspector";
import type { PlanningInspector } from "./PlanningInspector";

/** Where a run's `planning inspect` runs: its sandbox. A run with none fails: the runner never runs a worktree's file. */
export function inspectorFor(deps: Pick<AgentDeps, "runSandbox">): PlanningInspector {
  if (deps.runSandbox?.isAvailable) {
    return sandboxPlanningInspector(deps.runSandbox);
  }

  return async () => {
    throw new Error("planning inspect runs in the run's sandbox, and the run has none (the sandbox service is not set up).");
  };
}
