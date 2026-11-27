import { BugReportRun, FailureReportRun, flowMarkersOf, type ActionAgentRun, type RunStep } from "@powerloom/core";
import type { AgentRunSession } from "./AgentRunSession";
import type { ReadLog } from "./evidence/ReadLog";
import { evidenceProblems } from "./evidence/evidenceProblems";
import type { ItemRow } from "./models/ItemRow";
import type { RepoAccess } from "./models/RepoAccess";
import type { TaskContext } from "./models/TaskContext";
import { repoCatalogNames } from "./repos/agentRepos";
import { runSkillsOf } from "./skills/runSkillsOf";
import { outsideAccessContext } from "./stage";
import { insertHumanTask } from "./taskCreation/commitCreatedTasks";
import type { TaskCommitContext } from "./taskCreation/models/TaskCommitContext";

/** The run part of the ActionContext of a run's action calls: every such context takes it from here. */
export function actionAgentRunOf(context: TaskContext, session: Pick<AgentRunSession, "runId" | "commitRootRunId">, task: ItemRow, log: ReadLog, repos: Pick<RepoAccess, "repos">): ActionAgentRun {
  const { deps, agent } = context;
  const { runId, commitRootRunId: rootRunId } = session;
  const stepOf = (stepKey: string): RunStep => ({ rootRunId, stepKey });

  return {
    agent,
    task,
    runId,
    rootRunId,
    stepOf,
    access: outsideAccessContext(agent.id, runId, task),
    outside: deps.outside,
    reads: { evidenceProblems: (evidence) => evidenceProblems(evidence, log) },
    skills: runSkillsOf(deps, () => context.skills.skills),
    openedRepos: () => repoCatalogNames(repos.repos),
    bugReports: new BugReportRun(),
    failureReports: new FailureReportRun(),
    addHumanTask: (key, item) => insertHumanTask(deps.powerloomUrl, stepOf(key), personTaskContext(agent.id, runId, task), { ...item, data: {} }),
  };
}

// Under the run's task, in its vault and flow execution, so a flow waits for the person.
function personTaskContext(agentId: string, runId: number, task: ItemRow): TaskCommitContext {
  return { pbiId: null, vault: task.vault, parentTaskId: task.id, agent: agentId, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task) };
}
