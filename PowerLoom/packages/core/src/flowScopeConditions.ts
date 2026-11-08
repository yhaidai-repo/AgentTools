import { flowExecution, localItem } from "@powerloom/db";
import { eq, isNotNull, sql, type SQL } from "drizzle-orm";
import type { FlowScope } from "./models/FlowScope";

// The flow scopes filter in the same query, on the execution id the flow engine stamps on each task it creates.
export function flowScopeConditions(scope: FlowScope): SQL[] {
  const taskExecutionId = sql`${localItem.data}->>'flowExecutionId'`;
  const conditions: SQL[] = [];

  if (scope.flowRunsOnly) {
    conditions.push(isNotNull(taskExecutionId));
  }

  if (scope.executionId) {
    conditions.push(eq(taskExecutionId, scope.executionId));
  }

  if (scope.flowId) {
    conditions.push(sql`exists (select 1 from ${flowExecution} where ${flowExecution.id} = ${taskExecutionId} and ${flowExecution.flowId} = ${scope.flowId})`);
  }

  return conditions;
}
