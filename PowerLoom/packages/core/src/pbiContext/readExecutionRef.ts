import { flow, flowExecution, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { readFlowExecution } from "../flows";
import type { FlowExecution } from "../models/FlowExecution";
import type { FlowExecutionStep } from "../models/FlowExecutionStep";
import type { ParsedRef } from "../models/ParsedRef";
import { executionRef, pbiRef, runRef, taskRef } from "./refNames";
import { refJson } from "./refJson";

// FX-<n>: the execution with its flow, target and steps, as the Flow app computes them (readFlowExecution reads by vault,
// which a reference doesn't carry: the first query finds it with the flow's name).
export async function readExecutionRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const id = executionRef(ref.id);
  const [found] = await db.select({ vault: flowExecution.vault, flowName: flow.name }).from(flowExecution).innerJoin(flow, eq(flow.id, flowExecution.flowId)).where(eq(flowExecution.id, id));
  const execution = found ? await readFlowExecution(db, id, found.vault) : null;

  return execution && found ? refJson(executionView(execution, found.flowName)) : null;
}

export function executionView(execution: FlowExecution, flowName: string): object {
  return {
    ref: execution.id,
    flow: { id: execution.flowId, name: flowName, version: execution.flowVersion },
    status: execution.status,
    error: execution.error,
    startedAt: execution.startedAt,
    finishedAt: execution.finishedAt,
    target: execution.itemId === null ? null : taskRef(execution.itemId),
    pbi: execution.pbiId === null ? null : pbiRef(execution.pbiId),
    startedOverFrom: execution.startedOverFrom,
    startedOverAs: execution.startedOverAs,
    steps: execution.steps.map(stepView),
  };
}

function stepView(step: FlowExecutionStep): object {
  return {
    node: step.nodeId,
    agent: step.agent,
    action: step.kind,
    status: step.status,
    task: step.itemId === null ? null : taskRef(step.itemId),
    runs: step.runs,
    lastRun: step.lastRunId === null ? null : runRef(step.lastRunId),
  };
}
