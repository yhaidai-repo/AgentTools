import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import type { BugReportRun } from "../bugs/BugReportRun";
import type { FailureReportRun } from "../failureReports/FailureReportRun";
import type { OutsideAccessContext } from "./OutsideAccessContext";
import type { OutsideAccessServices } from "./OutsideAccessServices";
import type { ReadLogHook } from "./ReadLogHook";
import type { RunHumanTask } from "./RunHumanTask";
import type { RunSkills } from "./RunSkills";
import type { RunStep } from "./RunStep";

// The agent run an action is called in, with what an action needs of it; a person's call and a chat's have none.
export interface ActionAgentRun {
  agent: AgentDefinition;
  task: typeof localItem.$inferSelect;
  runId: number;
  /** The first run of the unfinished commit this run continues; its own id when it continues none. */
  rootRunId: number;
  /** Where a write of the run is journaled under `key`: a continued run that sends the key again writes nothing twice. */
  stepOf(key: string): RunStep;
  /** Who is reading, for the data access log. */
  access: OutsideAccessContext;
  outside: OutsideAccessServices;
  reads: ReadLogHook;
  skills: RunSkills;
  /** The catalog names of the repos the run has open now. */
  openedRepos(): string[];
  /** What the run has reported so far, for its caps and one failure report per cause. */
  bugReports: BugReportRun;
  failureReports: FailureReportRun;
  /** Adds a task for a person under the run's task, in its flow execution, journaled under `key`; its id. */
  addHumanTask(key: string, task: RunHumanTask): Promise<string>;
}
