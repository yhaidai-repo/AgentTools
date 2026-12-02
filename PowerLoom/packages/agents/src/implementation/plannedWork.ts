import type { PhasePlan } from "@powerloom/db";
import { INSPECT_SCHEMA_VERSION } from "../planning/readPlan";

// The inspect snapshot stored for a build that has no GSD phases (medium and trivial plans).
export const PHASELESS_INSPECT = { schema_version: INSPECT_SCHEMA_VERSION, phases: [] };

export function plannedTaskCount(plans: PhasePlan[]): number {
  return plans.flatMap((plan) => plan.tasks).length;
}

export function plannedFiles(plans: PhasePlan[]): string[] {
  return [...new Set(plans.flatMap((plan) => plan.tasks.flatMap((task) => task.files)).map(repoPath))];
}

// A path as git lists it: forward slashes, no leading ./
export function repoPath(path: string): string {
  return path.trim().split("\\").join("/").replace(/^\.\//, "");
}
