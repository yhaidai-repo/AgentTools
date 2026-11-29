import { branchFilesRefusal, defineTool, type ToolDefinition, type ToolResult } from "@agenttools/runtime";
import { z } from "zod";
import type { BuildContent } from "@powerloom/db";
import { buildChecksOf } from "./buildChecks";
import { BUILD_FIRST, EXECUTE_FIRST, checksText, donePlans, restoreFirst, unbuiltProblem, withChecks } from "./buildGate";
import { uatLine } from "./handOverPackage";
import type { BuildDraft } from "./models/BuildDraft";
import type { BuildTarget } from "./models/BuildTarget";
import type { ReportedBuild } from "./models/ReportedBuild";
import { readBuild } from "./readBuild";
import { ruleBreakProblem } from "./ruleBreaks";

// The implementation agent's output tool. The build is read from the worktree's .planning/ and git (what GSD and its
// executors left), so the stored build is what the person reviews; the agent adds only what no file holds. Nothing is
// written until the run succeeds. The target is null for a run without a worktree (no approval, or no repo). `askHandOverCommit` names the run's
// one hand-over commit and answers its message (null when the run builds nothing).
export function createImplementationTools(draft: BuildDraft, target: () => Promise<BuildTarget | null>, askHandOverCommit: (summary: string) => Promise<string | null>): ToolDefinition<any>[] {
  return [writeImplementationTool(draft, target, askHandOverCommit)];
}

function writeImplementationTool(draft: BuildDraft, target: () => Promise<BuildTarget | null>, askHandOverCommit: (summary: string) => Promise<string | null>) {
  return defineTool({
    name: "write_implementation",
    annotations: { readOnly: false },
    description: "Save the implementation of the PBI or task you work on once execute-phase and verify-work ran for every phase: each plan's progress, the commits, deviations, the verification matrix and the open UAT items are read from .planning/ and git; you add the summary, the pull request's title, the hand-over commit's summary, the verdict and the checkpoints you settled. PowerLoom records the last build and test this run's sandbox ran and saves nothing while the repo's build command has not passed, its test command has not run, or no plan is done. When the run ends, PowerLoom folds the branch's commits into one commit `#<id> <commit_summary>`. Another call replaces the earlier one. Then hand it over to a person.",
    input: {
      summary: z.string().min(1).describe("What the branch changes and why, in 3-6 sentences, for the person who reviews and pushes it"),
      pr_title: z.string().min(1).describe("The pull request's title: what it does, in the repo's style"),
      commit_summary: z.string().min(1).max(100).optional().describe("The one hand-over commit's summary, one short line without the id (PowerLoom writes `#<id> <commit_summary>`); the pull request's title when left out"),
      verdict: z.string().min(1).describe("The verification in one line, per phase: passed, gaps_found or human_needed with the score, and the build and test commands' last result"),
      checkpoints: z.array(z.object({
        plan: z.string().describe("The plan id, e.g. 01-02"),
        text: z.string().describe("What the executor stopped for (## CHECKPOINT REACHED)"),
        resolution: z.string().describe("How you settled it, or 'open: for the person' when only a person can"),
      })).default([]).describe("Every checkpoint an executor stopped at; empty when none"),
    },
    handler: async (input) => {
      const run = await target();
      const commitSummary = input.commit_summary ?? input.pr_title;

      // A continued run replays this call before its worktree is open: the build can't be read yet (the agent saves it again), but the commit it
      // named stays asked for, so the run still hands over one commit (KI-023).
      if (!run) {
        await askHandOverCommit(commitSummary);

        return { text: "Not saved: this run has no worktree to build in.", isError: true };
      }

      const saved = await saveBuild(draft, run, { summary: input.summary, prTitle: input.pr_title, verdict: input.verdict, checkpoints: input.checkpoints });

      return saved.isError ? saved : withHandOverCommit(saved, await askHandOverCommit(commitSummary));
    },
    replayOnResume: true,
  });
}

// PowerLoom, not the agent, says whether the branch was built: a configured build must have passed and a configured
// test must have run in this run's sandbox, and at least one plan must be done by GSD, or nothing is saved.
async function saveBuild(draft: BuildDraft, run: BuildTarget, reported: ReportedBuild): Promise<ToolResult> {
  const checks = buildChecksOf(run.buildLog.runs, run.place.commands);
  const unbuilt = unbuiltProblem(checks, run.place.commands);

  if (unbuilt) {
    return { text: [`Not saved: ${unbuilt}.`, ...restoreFirst(run.buildLog, run.place.repo), BUILD_FIRST].join("\n"), isError: true };
  }

  const added = await run.source.agentFilesAdded(run.place.baseBranch);

  if (added.length > 0) {
    return { text: `Not saved: ${branchFilesRefusal(added)}`, isError: true };
  }

  const reading = await readBuild(run.source, run.place, reported);

  if (!reading.ok) {
    return { text: `Not saved: ${reading.problem}.`, isError: true };
  }

  const broken = await ruleBreakProblem(run.source.planning, reading.inspect, run.askedQuestions);

  if (broken) {
    return { text: `Not saved: ${broken}`, isError: true };
  }

  const content = withChecks(reading.content, checks);

  if (donePlans(content) === 0) {
    return { text: `Not saved: 0 of ${content.plans.length} plans are done.\n${EXECUTE_FIRST}`, isError: true };
  }

  draft.build = { content, inspect: reading.inspect };

  return { text: savedText(content) };
}

// The run's commits are checkpoints: the person gets one commit (KI-023).
function withHandOverCommit(saved: ToolResult, message: string | null): ToolResult {
  return message ? { ...saved, text: `${saved.text}\nWhen the run ends, PowerLoom folds the branch's commits into one commit: ${message}. Don't squash, amend or reset the branch yourself.` } : saved;
}

function savedText(build: BuildContent): string {
  const uat = build.uat.map((item) => `- ${uatLine(item)}`);

  return [
    `Implementation saved: ${donePlans(build)} of ${build.plans.length} plans done, ${build.commits.length} commits on ${build.branch}, hand-over ${build.handOver.state}.`,
    `Build: ${checksText(build)}.`,
    "Hand it over now: hand_off to person, item task, intent review, gate none, titled to review the branch, push it and open the pull request; PowerLoom adds the branch, the worktree and the pull request description to the task. Steps: review the branch's one commit in the worktree; one step per open UAT item below; push the branch and open the pull request.",
    ...(uat.length > 0 ? ["Open UAT items:", ...uat] : ["No open UAT items."]),
  ].join("\n");
}
