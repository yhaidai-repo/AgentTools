import { planModeLevelOf, type BuildCommands, type PlanMode, type PlanModeLevel } from "@powerloom/db";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { PreparedImplementation } from "./models/PreparedImplementation";
import type { ReviewOutcome } from "./models/ReviewOutcome";
import { handOverInstructions } from "./handOverInstructions";
import { PLANNING_TASK_TYPE } from "./planningTaskType";
import { WORKTREE_SHELL_CONTRACT } from "./worktreeShellContract";

// What the first message says the run does, decided before it starts: build the approved plan in its worktree, hand the
// changes back to planning, or stop.
export function implementationBlock(prepared: PreparedImplementation): string {
  const { outcome } = prepared;

  if (outcome.kind === "replan") {
    return replanBlock(outcome, prepared.subject);
  }

  if (outcome.kind === "blocked") {
    return `<implementation outcome="blocked">\n${outcome.reason}\nDon't build. End with write_result, status blocked, naming this reason.\n</implementation>`;
  }

  if (outcome.kind === "unclear") {
    return unclearBlock(outcome);
  }

  return approvedBlock(prepared, outcome.reviewId, outcome.planVersion);
}

// The review's answers contradict its decision (KI-019): the person is asked what they meant, neither building nor handing back.
function unclearBlock(outcome: Extract<ReviewOutcome, { kind: "unclear" }>): string {
  return [
    `<implementation outcome="unclear">`,
    `${outcome.reason}. Don't build and don't hand back to planning.`,
    `hand_off to \`person\`, item \`question\`, intent ask: did ${outcome.reviewId} approve the plan or ask for changes? options "Approve the plan" and "Request changes" (the changes go in the answer), recommended null. Then write_result, status blocked, waiting_for the question.`,
    "</implementation>",
  ].join("\n");
}

function replanBlock(outcome: Extract<ReviewOutcome, { kind: "replan" }>, subject: WorkSubject): string {
  return [
    `<implementation outcome="replan">`,
    `Back to planning: ${outcome.reason}. Don't build.`,
    `hand_off to \`${PLANNING_TASK_TYPE}\` with intent continue: the package body carries the changes below as they were written, and refers to ${outcome.reviewId ?? `the ${subject}`} and the plan (${planRef(subject)}). Then write_result, status complete.`,
    "Changes:",
    outcome.corrections,
    "</implementation>",
  ].join("\n");
}

// How the agent names the plan: a PBI's by its reference, a task's by its version (it has no PBI reference).
function planRef(subject: WorkSubject): string {
  return subject === "PBI" ? "PBI-<id>:plan" : "the task's stored plan";
}

function approvedBlock(prepared: PreparedImplementation, reviewId: string | null, planVersion: number): string {
  const { workspace, commands } = prepared;

  return [
    `<implementation outcome="approved">`,
    reviewId ? `${reviewId} approved plan v${planVersion} (${planRef(prepared.subject)}): build it.` : `No plan approval is required (approval auto): build the latest plan, v${planVersion} (${planRef(prepared.subject)}).`,
    modeLine(prepared.mode),
    modeSteps(planModeLevelOf(prepared.mode), prepared.mode?.quickTask),
    `Repo: ${workspace?.repo.name ?? "-"}`,
    `Branch: ${workspace?.branch ?? "-"} (from ${workspace?.baseBranch ?? "-"}); commit locally only, never push.`,
    `Build command: ${commands.build ? `\`${commands.build}\`` : "none configured"}`,
    `Test command: ${commands.test ? `\`${commands.test}\`` : "none configured"}`,
    "Restore before the first build: sandbox_open, then sandbox_restore for this repo (with the solution or project as target when its root has none); missing packages mean restore, not an unbuildable repo.",
    buildRule(commands),
    "A restore or build failure is a blocker to report (write_result, status blocked, with the exact error), never a reason to hand over unbuilt code; an earlier conversation's \"feed unreachable\" or sandbox failure is to be retried in this run, not assumed.",
    "Your working folder is this branch's worktree, with the plan in .planning/ and .planning/config.json set for this run.",
    `Hand-over, after write_implementation: ${handOverInstructions(prepared.handOver)}`,
    WORKTREE_SHELL_CONTRACT,
    "</implementation>",
  ].join("\n");
}

// The mode planning chose; the run follows it and never decides it again.
function modeLine(mode: PlanMode | null | undefined): string {
  return `Mode: ${planModeLevelOf(mode)} — ${mode?.reason ?? "the plan was saved before modes existed, so the full GSD path applies"}`;
}

function modeSteps(level: PlanModeLevel, quickTask: string | undefined): string {
  if (level === "trivial") {
    return "Trivial: edit the files the plan names directly, with no sub-agent and no GSD execute, verify or quick step (gsd-fast is allowed, not required); commit, build and test in the sandbox, then write_implementation.";
  }

  if (level === "medium") {
    return `Medium: run the plan's quick task${quickTask ? ` (${quickTask})` : ""} with one gsd-executor sub-agent (no gsd-quick, gsd-execute-phase or gsd-plan-phase); build and test in the sandbox; run one gsd-verifier; fix what it finds in one round, then write_implementation.`;
  }

  return "Large: build the plan with GSD's full path (execute each phase, then verify), as your instructions say.";
}

// write_implementation saves nothing until the sandbox ran the configured commands (buildGate); without a build command
// the hand-over says it is unbuilt and names the missing setting.
function buildRule(commands: BuildCommands): string {
  if (!commands.build) {
    return "No build command is configured for this repo: the hand-over will say the branch is unbuilt; a person sets the command under Settings → Repositories.";
  }

  return `write_implementation saves the build only after \`${commands.build}\` passed${commands.test ? ` and \`${commands.test}\` ran` : ""} in this run's sandbox (PowerLoom records each build and test it runs).`;
}
