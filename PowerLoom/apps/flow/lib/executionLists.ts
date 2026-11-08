import type { ExecutionEntry } from "@/models/ExecutionEntry";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { FlowExecutionRow } from "@/models/FlowExecutionRow";

// The Executions canvas query's rows as the page sends them: the query already groups the executions per flow, newest
// first, and orders the flows by their latest start; here the JSON times become ISO strings like the other views'.

export function executionListsOf(rows: readonly FlowExecutionRow[]): FlowExecutionList[] {
  return rows.map((row) => ({ flowId: row.flowId, flowName: row.flowName, executions: row.executions.map(entryOf) }));
}

function entryOf(entry: ExecutionEntry): ExecutionEntry {
  return { id: entry.id, status: entry.status, startedAt: new Date(entry.startedAt).toISOString() };
}

/** The execution a frame opens on: its flow's newest. */
export function latestExecutionId(list: FlowExecutionList): string {
  return list.executions[0].id;
}
