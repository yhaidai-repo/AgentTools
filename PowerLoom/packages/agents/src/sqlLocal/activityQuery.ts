import { dataAccess, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, inArray, not, notLike, or, sql } from "drizzle-orm";
import { sameActor } from "./actorCondition";
import type { ActivityFilter } from "./models/ActivityFilter";
import type { ActivityGroup } from "./models/ActivityGroup";

// Enough to name who wrote; one row per agent, run and kind of write.
const MAX_GROUPS = 20;

// What changes the data of a server: sql_execute that committed (a dry run changes nothing) and the calls that load, restore or reset it.
const WRITES = or(
  and(eq(dataAccess.tool, "sql_execute"), notLike(dataAccess.request, "[dry run]%")),
  inArray(dataAccess.tool, ["sql_local_load", "sql_local_restore", "sql_local_reset"]),
);

// The successful writes to a server since the cut, grouped by actor and kind, newest first; the grouping, filtering and limit run in the query.
export async function recentWrites(db: PowerLoomDb, filter: ActivityFilter): Promise<ActivityGroup[]> {
  const conditions = [eq(dataAccess.vault, filter.vault), eq(dataAccess.resource, filter.instance), eq(dataAccess.outcome, "ok"), gte(dataAccess.startedAt, filter.since), WRITES];

  if (filter.exclude) {
    conditions.push(not(sameActor(filter.exclude)));
  }

  const lastAt = sql`max(${dataAccess.startedAt})`.mapWith(dataAccess.startedAt);
  const rows = await db
    .select({ agentId: dataAccess.agentId, runId: dataAccess.runId, tool: dataAccess.tool, writes: sql`count(*)`.mapWith(Number), lastAt })
    .from(dataAccess)
    .where(and(...conditions))
    .groupBy(dataAccess.agentId, dataAccess.runId, dataAccess.tool)
    .orderBy(desc(lastAt))
    .limit(MAX_GROUPS);

  return rows.map((row) => ({ agentId: row.agentId, runId: row.runId, tool: row.tool, writes: row.writes, lastAt: new Date(row.lastAt as unknown as string) }));
}
