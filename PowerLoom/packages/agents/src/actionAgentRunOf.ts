import type { ActionAgentRun } from "@powerloom/core";
import type { AgentRunSession } from "./AgentRunSession";
import type { ReadLog } from "./evidence/ReadLog";
import { evidenceProblems } from "./evidence/evidenceProblems";
import type { ItemRow } from "./models/ItemRow";
import type { TaskContext } from "./models/TaskContext";
import { outsideAccessContext } from "./stage";

/** The run part of the ActionContext of a run's action calls: every such context takes it from here. */
export function actionAgentRunOf({ deps, agent }: TaskContext, session: Pick<AgentRunSession, "runId" | "commitRootRunId">, task: ItemRow, log: ReadLog): ActionAgentRun {
  const { runId, commitRootRunId: rootRunId } = session;

  return {
    agent,
    task,
    runId,
    rootRunId,
    stepOf: (stepKey) => ({ rootRunId, stepKey }),
    access: outsideAccessContext(agent.id, runId, task),
    outside: deps.outside,
    reads: { evidenceProblems: (evidence) => evidenceProblems(evidence, log) },
  };
}
