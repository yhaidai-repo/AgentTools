import { runToolCall, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import type { ToolCallFilter } from "../models/ToolCallFilter";
import type { ToolFailureCount } from "../models/ToolFailureCount";

/** Each tool's calls and failed calls in the period, the most failed first, counted in the query (the partial index serves the failed ones);
 *  `onlyFailing` keeps the tools with at least one failed call. */
export async function loadToolFailureCounts(db: PowerLoomDb, filter: ToolCallFilter, limit: number, onlyFailing = false): Promise<ToolFailureCount[]> {
  const failed = sql<number>`(count(*) FILTER (WHERE NOT ${runToolCall.ok}))::int`;
  const lastFailedAt = sql<Date | null>`max(${runToolCall.calledAt}) FILTER (WHERE NOT ${runToolCall.ok})`.mapWith((value) => (value === null ? null : new Date(value)));

  return db
    .select({ tool: runToolCall.tool, calls: sql<number>`count(*)::int`, failed, lastFailedAt })
    .from(runToolCall)
    .where(and(...conditionsOf(filter)))
    .groupBy(runToolCall.tool)
    .having(onlyFailing ? sql`count(*) FILTER (WHERE NOT ${runToolCall.ok}) > 0` : undefined)
    .orderBy(desc(failed), desc(sql`count(*)`), runToolCall.tool)
    .limit(limit);
}

/** The latest calls matching the filter, newest first. */
export async function loadToolCalls(db: PowerLoomDb, filter: ToolCallFilter, limit: number) {
  return db
    .select({ at: runToolCall.calledAt, runId: runToolCall.runId, agentId: runToolCall.agentId, tool: runToolCall.tool, ok: runToolCall.ok, durationMs: runToolCall.durationMs, error: runToolCall.error })
    .from(runToolCall)
    .where(and(...conditionsOf(filter)))
    .orderBy(desc(runToolCall.calledAt), desc(runToolCall.id))
    .limit(limit);
}

function conditionsOf(filter: ToolCallFilter): SQL[] {
  const conditions = [eq(runToolCall.vault, filter.vault), gte(runToolCall.calledAt, filter.since)];

  if (filter.tool) {
    conditions.push(eq(runToolCall.tool, filter.tool));
  }

  if (filter.agent) {
    conditions.push(eq(runToolCall.agentId, filter.agent));
  }

  if (filter.runId !== undefined) {
    conditions.push(eq(runToolCall.runId, filter.runId));
  }

  if (filter.outcome && filter.outcome !== "any") {
    conditions.push(eq(runToolCall.ok, filter.outcome === "ok"));
  }

  return conditions;
}
