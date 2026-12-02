import type { BuildPlan, PhasePlan } from "@powerloom/db";
import { buildContent } from "./buildContent";
import type { BuildPlace } from "./models/BuildPlace";
import type { BuildReading } from "./models/BuildReading";
import type { BuildSource } from "./models/BuildSource";
import type { ReportedBuild } from "./models/ReportedBuild";
import { PHASELESS_INSPECT, plannedFiles, repoPath } from "./plannedWork";

// A trivial plan's build: no GSD files exist, so a plan counts as done when the branch has commits since its base that
// touch one of the plan's files. Nothing verifies it but the run's build and test (the gate that follows).
export async function readTrivialBuild(source: BuildSource, place: BuildPlace, reported: ReportedBuild): Promise<BuildReading> {
  const planned = place.plan?.plans ?? [];

  if (planned.length === 0) {
    return { ok: false, problem: "the approved plan lists no plan: there is nothing built to record" };
  }

  if (!source.filesChanged) {
    return { ok: false, problem: "this build source can't list the files the branch changed, so a trivial build can't be read" };
  }

  const changed = new Set((await source.filesChanged(place.baseBranch)).map(repoPath));
  const parts = { plans: planned.map((plan) => trivialPlan(plan, changed)), deviations: [], verification: [], uat: [] };

  return { ok: true, content: await buildContent(source, place, reported, parts), inspect: PHASELESS_INSPECT };
}

function trivialPlan(plan: PhasePlan, changed: Set<string>): BuildPlan {
  const touched = plannedFiles([plan]).filter((file) => changed.has(file));
  const tasksDone = plan.tasks.filter((task) => task.files.some((file) => changed.has(repoPath(file)))).length;

  return {
    id: plan.id,
    phase: plan.phase,
    wave: plan.wave,
    objective: plan.objective,
    status: touched.length > 0 ? "done" : "pending",
    tasksDone,
    tasksTotal: plan.tasks.length,
    changedFiles: touched,
    oneLiner: "",
  };
}
