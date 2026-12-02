import type { BuildContent, BuildDeviation, BuildPlan, HandOverState, OpenUatItem, PhaseVerification } from "@powerloom/db";
import type { BuildPlace } from "./models/BuildPlace";
import type { BuildSource } from "./models/BuildSource";
import type { BuildParts } from "./models/BuildParts";
import type { ReportedBuild } from "./models/ReportedBuild";

const ACCEPTED_VERIFICATIONS = ["passed", "human_needed"];

// The build as every mode stores it: the plans, deviations, verification and UAT items its reader found, with the branch's
// commits, the run's place and what only the agent knows.
export async function buildContent(source: BuildSource, place: BuildPlace, reported: ReportedBuild, parts: BuildParts): Promise<BuildContent> {
  const mode = place.plan?.mode;

  return {
    summary: reported.summary,
    planVersion: place.planVersion,
    repo: place.repo,
    branch: place.branch,
    baseBranch: place.baseBranch,
    worktree: place.worktree,
    headSha: await source.head(),
    commands: place.commands,
    plans: parts.plans,
    commits: await source.commits(place.baseBranch),
    deviations: [...parts.deviations, ...rulesDeviations(place)],
    checkpoints: reported.checkpoints,
    verification: parts.verification,
    uat: parts.uat,
    handOver: { state: handOverState(parts.plans, parts.verification, parts.uat), verdict: reported.verdict, prTitle: reported.prTitle, itemId: null },
    ...(mode ? { mode } : {}),
  };
}

function rulesDeviations({ rulesProblem }: BuildPlace): BuildDeviation[] {
  return rulesProblem ? [{ plan: "all", text: rulesProblem }] : [];
}

// Gaps when a plan isn't done or a phase's verification failed or never ran; a person's tests left when the verifier
// needs a human or UAT tests are open; ready otherwise.
function handOverState(plans: BuildPlan[], verification: PhaseVerification[], uat: OpenUatItem[]): HandOverState {
  const hasGaps = plans.some((plan) => plan.status !== "done") || verification.some((phase) => !ACCEPTED_VERIFICATIONS.includes(phase.status));

  if (hasGaps) {
    return "gaps";
  }

  return uat.length > 0 || verification.some((phase) => phase.status === "human_needed") ? "needs-person" : "ready";
}
