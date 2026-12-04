import { testSuiteOfDescription, testSuiteProblem } from "@powerloom/core";
import type { ItemRow } from "../models/ItemRow";
import type { SuiteScope } from "./models/SuiteScope";

// The suite a test task uses: its test-suite block (the block's repo), else, as a build run, the repos the run opened. A task with neither has no repo,
// and nothing is saved.
export function suiteScopeOf(task: ItemRow, runRepos: string[]): SuiteScope {
  const block = testSuiteOfDescription(task.body ?? "");

  if (block === null) {
    return { mode: "build", block: null, repos: distinct(runRepos), features: [], notes: [], build: "" };
  }

  return { mode: block.mode, block, repos: [block.repo], features: block.features, notes: block.notes, build: block.build };
}

// An invalid block can't be used: the task is blocked with the reason before a run starts.
export function suiteInputProblem(task: ItemRow): string | null {
  const problem = testSuiteProblem(task.body ?? "");

  return problem === null ? null : `The test-suite block of the task's description is invalid: ${problem}`;
}

function distinct(repos: string[]): string[] {
  return [...new Map(repos.map((repo) => [repo.toLowerCase(), repo])).values()];
}
