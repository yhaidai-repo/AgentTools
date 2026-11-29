import type { BuildContent, OpenUatItem } from "@powerloom/db";
import { checksText } from "./buildGate";

// The pull request a person opens from the branch (user decision 2026-10-29: the agent never pushes): the summary, the
// changes by plan, the verification verdict, the open UAT items and the deviations.
export function pullRequestBody(build: BuildContent): string {
  return [
    "## Summary",
    build.summary,
    "## Changes by plan",
    ...build.plans.map((plan) => `- **${plan.id}** ${plan.objective}${plan.oneLiner ? `: ${plan.oneLiner}` : ""} (${plan.status}, ${plan.tasksDone}/${plan.tasksTotal} tasks)`),
    "## Verification",
    build.handOver.verdict,
    ...build.verification.map((phase) => `- Phase ${phase.phase}: ${phase.status}${phase.score ? ` (${phase.score})` : ""}`),
    ...listSection("## Open UAT items", build.uat.map((item) => `- [ ] ${uatLine(item)}`)),
    ...listSection("## Deviations from the plan", build.deviations.map((deviation) => `- ${deviation.plan}: ${deviation.text}`)),
  ].join("\n\n");
}

// What PowerLoom puts at the top of the hand-over task: where the branch and its worktree are, the state, and the pull
// request ready to paste.
export function handOverBlock(build: BuildContent, isHeld: boolean): string {
  return [
    `**Branch:** \`${build.branch}\` in ${build.repo}, from \`${build.baseBranch}\`, head \`${build.headSha ?? "-"}\`, ${commitsText(build)}; nothing is pushed.`,
    `**Worktree:** \`${build.worktree}\`${isHeld ? " (kept for this task until it closes)" : ""}.`,
    `**Hand-over:** ${build.handOver.state}: ${build.handOver.verdict}`,
    `**Build in the sandbox:** ${checksText(build)}`,
    "### Pull request",
    `**Title:** ${build.handOver.prTitle}`,
    pullRequestBody(build),
  ].join("\n\n");
}

// The open UAT tests, each a step of the hand-over task.
export function uatLine(item: OpenUatItem): string {
  return `Phase ${item.phase}, test ${item.test}: ${item.name} (${item.result}${item.reason ? `: ${item.reason}` : ""})`;
}

// The branch's one hand-over commit by its message (KI-023), or how many local commits it has when they were not folded.
function commitsText(build: BuildContent): string {
  const [only] = build.commits;

  return build.commits.length === 1 ? `one local commit \`${only.message}\`` : `${build.commits.length} local commits`;
}

function listSection(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? [heading, lines.join("\n")] : [];
}
