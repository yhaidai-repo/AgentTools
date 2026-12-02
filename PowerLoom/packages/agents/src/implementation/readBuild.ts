import type { BuildDeviation, BuildPlan, BuildPlanStatus, OpenUatItem, PhaseVerification } from "@powerloom/db";
import { planModeLevelOf } from "@powerloom/db";
import { inspectProblem } from "../planning/readPlan";
import { frontmatterField } from "../planning/planFileSections";
import type { InspectPhase } from "../planning/models/InspectPhase";
import type { InspectPlan } from "../planning/models/InspectPlan";
import type { InspectUatItem } from "../planning/models/InspectUatItem";
import type { PlanningFolder } from "../planning/models/PlanningFolder";
import type { PlanningInspect } from "../planning/models/PlanningInspect";
import { buildContent } from "./buildContent";
import { summaryDeviations, summaryOneLiner, verificationTruths } from "./buildFileSections";
import type { BuildPlace } from "./models/BuildPlace";
import type { BuildReading } from "./models/BuildReading";
import type { BuildSource } from "./models/BuildSource";
import type { ReportedBuild } from "./models/ReportedBuild";
import { readQuickBuild } from "./readQuickBuild";
import { readTrivialBuild } from "./readTrivialBuild";

const DONE_TASK_STATUSES = ["done", "complete", "completed"];
const MISSING_VERIFICATION = "missing";

// One phase's build as its files left it.
interface PhaseBuild {
  plans: BuildPlan[];
  deviations: BuildDeviation[];
  verification: PhaseVerification;
  uat: OpenUatItem[];
}

// The build as the approved plan's mode builds it (KI-039): a large plan with GSD's phases, a medium one with the quick
// task's SUMMARY and VERIFICATION, a trivial one with the branch's commits only. The agent adds only what no file holds
// (ReportedBuild).
export async function readBuild(source: BuildSource, place: BuildPlace, reported: ReportedBuild): Promise<BuildReading> {
  const level = planModeLevelOf(place.plan?.mode);

  if (level === "medium") {
    return readQuickBuild(source, place, reported);
  }

  return level === "trivial" ? readTrivialBuild(source, place, reported) : readPhasedBuild(source, place, reported);
}

// A large plan's build as GSD and git left it: inspect gives each plan's progress, the verifier's status and the open UAT
// tests; each SUMMARY.md its one-liner and deviations; each VERIFICATION.md its score and truths; git the branch's commits.
async function readPhasedBuild(source: BuildSource, place: BuildPlace, reported: ReportedBuild): Promise<BuildReading> {
  const inspect = await source.planning.inspect();
  const problem = inspectProblem(inspect);

  if (problem) {
    return { ok: false, problem };
  }

  const phases = await Promise.all(((inspect as PlanningInspect).phases ?? []).map((phase) => readPhase(source.planning, phase)));
  const plans = phases.flatMap((phase) => phase.plans);

  if (plans.length === 0) {
    return { ok: false, problem: "planning inspect lists no plan: there is nothing built to record" };
  }

  const parts = {
    plans,
    deviations: phases.flatMap((phase) => phase.deviations),
    verification: phases.map((phase) => phase.verification),
    uat: phases.flatMap((phase) => phase.uat),
  };

  return { ok: true, content: await buildContent(source, place, reported, parts), inspect };
}

async function readPhase(folder: PlanningFolder, phase: InspectPhase): Promise<PhaseBuild> {
  const current = (phase.plans ?? []).filter((plan) => !plan.superseded);
  const summaries = await Promise.all(current.map(async (plan) => (await folder.read(`phases/${phase.dir}/${summaryFile(plan)}`)) ?? ""));
  const verification = (await folder.read(`phases/${phase.dir}/${phase.phase_id}-VERIFICATION.md`)) ?? "";

  return {
    plans: current.map((plan, index) => buildPlan(phase.phase_id, plan, summaries[index])),
    deviations: current.flatMap((plan, index) => summaryDeviations(summaries[index], plan.id)),
    verification: phaseVerification(phase, verification),
    uat: (phase.uat?.unresolved ?? []).map((item) => uatItem(phase.phase_id, item)),
  };
}

// The plan's SUMMARY.md sits beside its PLAN.md: 01-02-PLAN.md → 01-02-SUMMARY.md.
function summaryFile(plan: InspectPlan): string {
  return plan.file.replace(/-PLAN\.md$/i, "-SUMMARY.md");
}

function buildPlan(phase: string, plan: InspectPlan, summary: string): BuildPlan {
  const tasks = plan.tasks ?? [];
  const tasksDone = plan.hasSummary ? tasks.length : tasks.filter((task) => DONE_TASK_STATUSES.includes((task.status ?? "").toLowerCase())).length;

  return {
    id: plan.id,
    phase,
    wave: plan.wave ?? 1,
    objective: plan.objective ?? "",
    status: planStatus(plan, tasksDone),
    tasksDone,
    tasksTotal: tasks.length,
    changedFiles: plan.changedFiles ?? [],
    oneLiner: summaryOneLiner(summary),
  };
}

function planStatus(plan: InspectPlan, tasksDone: number): BuildPlanStatus {
  if (plan.hasSummary) {
    return "done";
  }

  return tasksDone > 0 ? "partial" : "pending";
}

// The verifier's report wins over inspect's status; a phase without either was never verified.
function phaseVerification(phase: InspectPhase, report: string): PhaseVerification {
  const status = frontmatterField(report, "status") || phase.verification?.status || MISSING_VERIFICATION;

  return { phase: phase.phase_id, status, score: frontmatterField(report, "score"), truths: verificationTruths(report) };
}

function uatItem(phase: string, item: InspectUatItem): OpenUatItem {
  return { phase, test: String(item.test ?? ""), name: item.name ?? "", result: item.result ?? "", reason: item.reason ?? "" };
}
