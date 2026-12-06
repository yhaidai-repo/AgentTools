import type { ActionAgentRun } from "../models/ActionAgentRun";
import { testSuiteOfDescription } from "./taskInput";

/** The repos whose test cases a run works on: its task's suite input repo first, then the repos it opened. */
export function runSuiteRepos(run: ActionAgentRun): string[] {
  const suite = testSuiteOfDescription(run.task.body ?? "");

  return [...new Set([...(suite ? [suite.repo] : []), ...run.openedRepos()])];
}
