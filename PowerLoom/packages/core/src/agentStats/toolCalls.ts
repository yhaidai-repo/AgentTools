import { dataAccess, type DataAccessOutcome, type PowerLoomDb } from "@powerloom/db";
import { and, ne, sql, type SQL } from "drizzle-orm";
import type { ToolCallCount } from "../models/ToolCallCount";
import type { ToolConnectionCount } from "../models/ToolConnectionCount";
import { callsInPeriod } from "./dataAccess";

// The SDK's error when a model calls a name that is no tool: such a name is not a tool and stays out of the counts.
export const NO_SUCH_TOOL_TEXT = "No such tool available";

/** Each tool's calls in the period by the chosen agent, split by outcome, and the agents that made them, counted in the query.
 *  A name whose every call failed with the SDK's "No such tool available" is left out. */
export async function loadToolCallCounts(db: PowerLoomDb, vault: string, since: Date, agent: string): Promise<ToolCallCount[]> {
  return db
    .select({
      tool: dataAccess.tool,
      kind: sql<string>`min(${dataAccess.kind})`,
      calls: sql<number>`count(*)::int`,
      ok: outcomeCount("ok"),
      refused: outcomeCount("refused"),
      denied: outcomeCount("denied"),
      failed: outcomeCount("failed"),
      callers: sql<string[]>`array_agg(DISTINCT ${dataAccess.agentId} ORDER BY ${dataAccess.agentId})`,
    })
    .from(dataAccess)
    .where(callsInPeriod(vault, since, agent))
    .groupBy(dataAccess.tool)
    .having(sql`count(*) FILTER (WHERE NOT (${dataAccess.outcome} = 'failed' AND ${dataAccess.reason} LIKE ${`%${NO_SUCH_TOOL_TEXT}%`})) > 0`);
}

/** The connections each tool reached in the period by the chosen agent, with their calls. A call whose resource is the
 *  tool itself reached no connection (a vault read, a hand-off). */
export async function loadToolConnectionCounts(db: PowerLoomDb, vault: string, since: Date, agent: string): Promise<ToolConnectionCount[]> {
  return db
    .select({ tool: dataAccess.tool, kind: dataAccess.kind, resource: dataAccess.resource, target: dataAccess.target, calls: sql<number>`count(*)::int` })
    .from(dataAccess)
    .where(and(callsInPeriod(vault, since, agent), ne(dataAccess.resource, dataAccess.tool), ne(dataAccess.resource, "")))
    .groupBy(dataAccess.tool, dataAccess.kind, dataAccess.resource, dataAccess.target)
    .orderBy(sql`count(*) desc`);
}

function outcomeCount(outcome: DataAccessOutcome): SQL<number> {
  return sql<number>`(count(*) FILTER (WHERE ${dataAccess.outcome} = ${outcome}))::int`;
}
