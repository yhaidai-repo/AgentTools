import { and, eq, inArray } from "drizzle-orm";
import { pullRequest, type localItem, type workItem, type PowerLoomDb } from "@powerloom/db";
import type { RepoAccess } from "../models/RepoAccess";
import { buildPbiMessage } from "../refinement/pbiMessage";
import { reposBlock } from "../repos/reposBlock";
import { pbiCriteriaLines } from "../tasks/userTasks";
import { loadChildBugs } from "./childBugs";
import type { ChildBug } from "./models/ChildBug";
import type { PreviousReport } from "./models/PreviousReport";
import { childBugsBlock } from "./renderChildBugs";
import { loadPreviousReport } from "./previousReport";
import { previousReportBlock } from "./renderPreviousReport";

type ItemRow = typeof localItem.$inferSelect;
type WorkItemRow = typeof workItem.$inferSelect;

const PC_BRANCH = "The branch is only on this PC, not pushed: start_stack builds it from the PC's checkout, so start it as named. The Azure DevOps and code tools can't see it; that is no reason to ask for a push.";

// A branch only PowerLoom's runner has (origin runner): DevHub never sees the runner's clone, so start_stack sends the branch's commits to it.
const RUNNER_BRANCH = "The branch is only in PowerLoom's runner (an unpushed PowerLoom branch), not pushed and not in any checkout on this PC. start_stack sends its commits to DevHub, which builds them from a clone of its own; no checkout of the person is written. Start it as named. start_stack refuses, and starts nothing, while the vault's Settings → DevHub \"Build unpushed PowerLoom branches on this PC\" is off, or while the branch changes agent control files or build files (project, solution and MSBuild files, package manifests and lockfiles, `nuget.config`, `.npmrc`, Dockerfiles, scripts) that no person approved at that very commit (start_stack then creates a task that asks a person, naming the files; your task runs again when it is closed). On a refusal, end with write_result status blocked and quote its message: it names what a person does (turn the setting on, approve the commit in the task it names, or push). Don't ask for a push to get around it. The Azure DevOps and code tools see the branch only as \"local, not pushed\".";

type TaskData = { goal?: string; depth?: number; reason?: string; outOfScope?: string | null; pullRequestId?: number; branch?: string; repo?: string; dependsOn?: string[]; userNotes?: string };

// The first message: the test task, the PBI with everything attached to it, the task's latest report when it has
// one, and the repos. The refinement (test data), the plan (its tests) and the test cases are one ref_read /
// read_test_cases call away, named here.
export async function buildTestMessage(db: PowerLoomDb, vaultRoot: string, task: ItemRow, pbi: WorkItemRow, repos: RepoAccess): Promise<string> {
  const pbiMessage = (await buildPbiMessage(db, vaultRoot, pbi)).replace(/^Refine this PBI\.\n\n/, "");
  const previous = await loadPreviousReport(db, task.id);
  const origin = await unpushedBranchOrigin(db, pbi.vault, task);
  const bugs = await loadChildBugs(db, pbi.adoId);

  return composeTestMessage(task, pbi.adoId, pbiMessage, previous, repos, origin === "pc", bugs, origin === "runner");
}

// A test task without a PBI (a flow in a vault without Azure DevOps): the task is the whole assignment. The test cases are
// the ones the run can read, else the run writes its own.
export async function buildTaskTestMessage(db: PowerLoomDb, task: ItemRow, repos: RepoAccess): Promise<string> {
  const previous = await loadPreviousReport(db, task.id);
  const origin = await unpushedBranchOrigin(db, task.vault, task);

  return composeTaskTestMessage(task, previous, repos, origin === "pc", origin === "runner");
}

export function composeTaskTestMessage(task: ItemRow, previous: PreviousReport | null, repos: RepoAccess, branchOnPc = false, branchOnRunner = false): string {
  const opening = previous ? "Test this task: continue from the task's latest report below, running the cases that have no pass yet." : "Test this task: analyse what it asks against the test cases you can read, write your own cases for the rest, then plan the cases.";

  return [
    opening,
    taskBlock(task, branchOnPc, branchOnRunner),
    taskNotesBlock(task),
    ...(previous ? [previousReportBlock(previous)] : []),
    taskWhereToLook(),
    reposBlock(repos),
  ].join("\n\n");
}

// The branch under test is a branch review of a branch that isn't pushed: origin pc (user 2026-10-21), which DevHub builds from the PC's checkout, or origin runner (local changes, stage 3),
// which only PowerLoom's runner has and DevHub builds from an imported bundle. The Azure DevOps and code tools don't see either. Read on every run, so a push ends it.
export async function unpushedBranchOrigin(db: PowerLoomDb, vault: string, task: ItemRow): Promise<"pc" | "runner" | null> {
  const { branch, repo } = (task.data ?? {}) as TaskData;

  if (!branch || !repo) {
    return null;
  }

  const rows = await db.select({ origin: pullRequest.origin }).from(pullRequest)
    .where(and(eq(pullRequest.vault, vault), eq(pullRequest.repoName, repo), eq(pullRequest.sourceRef, `refs/heads/${branch}`), inArray(pullRequest.origin, ["pc", "runner"]), eq(pullRequest.isListed, true)));
  const origins = rows.map((row) => row.origin);

  return origins.includes("runner") ? "runner" : origins.includes("pc") ? "pc" : null;
}

// A task with a report continues it: the plan is executed, not derived again.
export function composeTestMessage(task: ItemRow, pbiId: number, pbiMessage: string, previous: PreviousReport | null, repos: RepoAccess, branchOnPc = false, bugs: ChildBug[] = [], branchOnRunner = false): string {
  const opening = previous ? "Test this PBI: continue from the task's latest report below, running the cases that have no pass yet." : "Test this PBI: analyse its acceptance criteria against its test cases, then plan the cases.";

  return [
    opening,
    taskBlock(task, branchOnPc, branchOnRunner),
    taskNotesBlock(task),
    pbiMessage,
    ...(previous ? [previousReportBlock(previous)] : []),
    ...(bugs.length > 0 ? [childBugsBlock(bugs)] : []),
    whereToLook(pbiId),
    reposBlock(repos),
  ].join("\n\n");
}

export function taskBlock(task: ItemRow, branchOnPc: boolean, branchOnRunner: boolean): string {
  const data = (task.data ?? {}) as TaskData;

  return [
    "<task>",
    `Id: ${task.id}`,
    `Title: ${task.title}`,
    `Goal: ${data.goal ?? task.body ?? task.title}`,
    ...pbiCriteriaLines(task),
    ...(data.branch ? [`Branch under test: ${data.branch}`] : []),
    ...(data.branch && branchOnPc ? [PC_BRANCH] : []),
    ...(data.branch && branchOnRunner ? [RUNNER_BRANCH] : []),
    ...(data.pullRequestId ? [`Pull request: ${data.pullRequestId}`] : []),
    ...(data.reason ? [`Why it was created: ${data.reason}`] : []),
    ...(data.outOfScope ? [`Out of scope: ${data.outOfScope}`] : []),
    ...(data.dependsOn?.length ? [`Waited for: ${data.dependsOn.join(", ")} (their answers are in the items above)`] : []),
    `Depth: ${data.depth ?? 1}`,
    "</task>",
  ].join("\n");
}

// The user's own notes on this test task (user decision 2026-10-21): data, environment or cases to check first.
export function taskNotesBlock(task: ItemRow): string {
  const notes = ((task.data ?? {}) as TaskData).userNotes?.trim();

  return notes ? `<task-notes>\nThe user's notes on this test task; follow them where they apply:\n${notes}\n</task-notes>` : "<task-notes>none</task-notes>";
}

function taskWhereToLook(): string {
  return [
    "<where-to-look>",
    "- The task above: what it asks is what you prove; there is no PBI.",
    "- The hand-offs and items above: the result of the step before you, and answers to earlier questions.",
    "- ref_read(\"TR-<id>\"): an earlier report in full, when the previous-report block above isn't enough.",
    "</where-to-look>",
  ].join("\n");
}

function whereToLook(pbiId: number): string {
  return [
    "<where-to-look>",
    `- read_test_cases: the Azure DevOps test cases of PBI-${pbiId} (then ref_read("TC-<id>") for one in full).`,
    `- ref_read("PBI-${pbiId}:refinement"): the refinement, with the test data it found or asked for.`,
    `- ref_read("PBI-${pbiId}:plan"): the plan, its requirements coverage and the tests of its plans.`,
    "- The items above: answers to earlier questions, including an approval of an earlier plan.",
    "- ref_read(\"TR-<id>\"): an earlier report in full, when the previous-report block above isn't enough.",
    "</where-to-look>",
  ].join("\n");
}
