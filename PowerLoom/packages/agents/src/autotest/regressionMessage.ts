import { renderTestCasesFull } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ItemRow } from "../models/ItemRow";
import type { RepoAccess } from "../models/RepoAccess";
import { reposBlock } from "../repos/reposBlock";
import type { SuiteRunState } from "../testSuite/models/SuiteRunState";
import { batchFiles } from "../testSuite/regressionBatch";
import { taskBlock, taskNotesBlock, unpushedBranchOrigin } from "./testMessage";

const OPENING = "Regression: replay the saved Active test cases below on the build under test and report one verdict per case. Write no analysis and no plan, and ask nothing: starting this task is the approval. Change no case: a case that no longer matches the product is a finding (outdated_case), not an edit.";

// The first message of a regression run: the task, the suite input, and the batch's cases in full (with the version of each). It carries no PBI: what is
// proved is what the cases already say.
export async function buildRegressionMessage(db: PowerLoomDb, task: ItemRow, state: SuiteRunState, repos: RepoAccess): Promise<string> {
  const origin = await unpushedBranchOrigin(db, task.vault, task);

  return composeRegressionMessage(task, state, repos, origin === "pc", origin === "runner");
}

export function composeRegressionMessage(task: ItemRow, state: SuiteRunState, repos: RepoAccess, branchOnPc = false, branchOnRunner = false): string {
  return [
    OPENING,
    taskBlock(task, branchOnPc, branchOnRunner),
    taskNotesBlock(task),
    suiteInputBlock(state),
    batchBlock(state),
    whereToLook(),
    reposBlock(repos),
  ].join("\n\n");
}

function suiteInputBlock(state: SuiteRunState): string {
  const { scope } = state;

  return [
    "<suite>",
    "Mode: regression",
    `Repo: ${scope.repos.join(", ")}`,
    `Features: ${scope.features.length > 0 ? scope.features.join(", ") : "every feature of the repo"}`,
    `Build under test: ${scope.build || "not named (the deployed build, or the branch above)"}`,
    "</suite>",
  ].join("\n");
}

function batchBlock(state: SuiteRunState): string {
  const { batch, previous } = state;

  if (batch.cases.length === 0) {
    return `<regression-batch>\nNo Active case is left to replay${skippedText(state)}. Write a complete report with no case and say so in the summary.\n</regression-batch>`;
  }

  const earlier = previous?.report.mode === "regression" && (previous.report.suite?.remaining ?? 0) > 0 ? ` Earlier runs of this task replayed other cases (${previous.id}); their verdicts are kept.` : "";
  const header = `This run replays ${batch.cases.length} Active case(s); ${batch.remaining} more wait for the next run of this task${skippedText(state)}.${earlier} Cite each case by its ref CASE-<n> and give it one result.`;

  return `<regression-batch>\n${header}\n${renderTestCasesFull(batchFiles(state.files, batch))}\n</regression-batch>`;
}

function skippedText(state: SuiteRunState): string {
  const { skippedDrafts } = state.batch;

  return skippedDrafts > 0 ? `; ${skippedDrafts} Draft case(s) are skipped until a person approves them` : "";
}

function whereToLook(): string {
  return [
    "<where-to-look>",
    "- The batch above: the cases, as saved.",
    "- ref_read(\"TR-<id>\"): the task's earlier report in full, when one is named above.",
    "- testSuite_read: other saved cases, when a case's expected result depends on one.",
    "</where-to-look>",
  ].join("\n");
}
