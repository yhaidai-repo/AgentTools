import type { BuildPlan, BuildPlanStatus, PhasePlan, PhaseVerification } from "@powerloom/db";
import { frontmatterField } from "../planning/planFileSections";
import { buildContent } from "./buildContent";
import { summaryDeviations, summaryOneLiner, verificationTruths } from "./buildFileSections";
import type { BuildPlace } from "./models/BuildPlace";
import type { BuildReading } from "./models/BuildReading";
import type { BuildSource } from "./models/BuildSource";
import type { QuickTask } from "./models/QuickTask";
import type { ReportedBuild } from "./models/ReportedBuild";
import { PHASELESS_INSPECT, plannedFiles, plannedTaskCount } from "./plannedWork";

const QUICK_PHASE = "quick";
const SUMMARY_COMPLETE = "complete";
const MISSING_VERIFICATION = "missing";
const UP_TO_PLANNING = /^.*\.planning\//;
const QUICK_FOLDER = /^(quick\/(\d{6}-[a-z0-9]+)(?:-[^/]*)?)\/?$/i;

// A medium plan's build as its quick task left it: one executor's SUMMARY.md (`status: complete` is the plan done) and, when
// the verifier ran, VERIFICATION.md, both beside the task's PLAN.md as `<id>-SUMMARY.md` and `<id>-VERIFICATION.md`. GSD's
// phases don't exist, so the one plan and its verification are phase `quick`.
export async function readQuickBuild(source: BuildSource, place: BuildPlace, reported: ReportedBuild): Promise<BuildReading> {
  const task = quickTaskOf(place.plan?.mode?.quickTask);

  if (!task) {
    return { ok: false, problem: "the approved plan names no quick task folder (.planning/quick/<id>-<slug>): there is nothing built to record" };
  }

  const summary = (await source.planning.read(`${task.dir}/${task.id}-SUMMARY.md`)) ?? "";
  const report = (await source.planning.read(`${task.dir}/${task.id}-VERIFICATION.md`)) ?? "";
  const parts = {
    plans: [quickPlan(task, place.plan?.plans ?? [], summary)],
    deviations: summaryDeviations(summary, task.id),
    verification: [quickVerification(report)],
    uat: [],
  };

  return { ok: true, content: await buildContent(source, place, reported, parts), inspect: PHASELESS_INSPECT };
}

// The task's folder inside .planning/ and its id (`260808-abc` of `quick/260808-abc-some-slug`); null for anything else.
function quickTaskOf(folder: string | undefined): QuickTask | null {
  const path = (folder ?? "").split("\\").join("/").replace(UP_TO_PLANNING, "");
  const found = QUICK_FOLDER.exec(path);

  return found ? { dir: found[1], id: found[2] } : null;
}

function quickPlan(task: QuickTask, planned: PhasePlan[], summary: string): BuildPlan {
  const status = summaryStatus(summary);
  const tasksTotal = plannedTaskCount(planned);

  return {
    id: task.id,
    phase: QUICK_PHASE,
    wave: 1,
    objective: planned[0]?.objective ?? "",
    status,
    tasksDone: status === "done" ? tasksTotal : 0,
    tasksTotal,
    changedFiles: plannedFiles(planned),
    oneLiner: summaryOneLiner(summary),
  };
}

// The executor's SUMMARY.md marks the plan done with `status: complete`; one without it stopped part way.
function summaryStatus(summary: string): BuildPlanStatus {
  if (summary === "") {
    return "pending";
  }

  return frontmatterField(summary, "status").toLowerCase() === SUMMARY_COMPLETE ? "done" : "partial";
}

function quickVerification(report: string): PhaseVerification {
  const status = frontmatterField(report, "status") || MISSING_VERIFICATION;

  return { phase: QUICK_PHASE, status, score: frontmatterField(report, "score"), truths: verificationTruths(report) };
}
