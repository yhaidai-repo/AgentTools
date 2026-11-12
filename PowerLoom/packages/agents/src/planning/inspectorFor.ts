import type { AgentDeps } from "../models/AgentDeps";
import { sandboxPlanningInspector } from "../sandbox/sandboxPlanningInspector";
import { localPlanningInspector } from "./localPlanningInspector";
import type { PlanningInspector } from "./PlanningInspector";

/** Where a run's `planning inspect` runs: its sandbox. The runner's own process only on the development switch (AGENT_SHELL_LOCAL=1); otherwise it fails. */
export function inspectorFor(deps: Pick<AgentDeps, "runSandbox">): PlanningInspector {
  if (deps.runSandbox?.isAvailable) {
    return sandboxPlanningInspector(deps.runSandbox);
  }

  if (process.env.AGENT_SHELL_LOCAL === "1") {
    return localPlanningInspector;
  }

  return async () => {
    throw new Error("planning inspect runs in the run's sandbox, and the run has none (the sandbox service is not set up).");
  };
}
