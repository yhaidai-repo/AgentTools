import { dataAccess, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, like, or, sql } from "drizzle-orm";
import { sameActor } from "./actorCondition";
import type { JournalFilter } from "./models/JournalFilter";
import type { JournalRow } from "./models/JournalRow";

const HOUR_MS = 3_600_000;
// More of a request than the journal shows, so the password masking sees a whole value; the journal cuts it itself.
const REQUEST_CHARS = 1_000;

// What the journal lists: the writes of sql_execute and every sql_local_* call (a LIKE with the underscores escaped).
const JOURNAL_TOOLS = or(eq(dataAccess.tool, "sql_execute"), like(dataAccess.tool, "sql\\_local\\_%"));

// The newest matching data access log rows of the vault: the filtering, ordering and the limit run in the query.
export async function journalRows(db: PowerLoomDb, filter: JournalFilter, now: Date = new Date()): Promise<JournalRow[]> {
  const since = new Date(now.getTime() - filter.sinceHours * HOUR_MS);
  const conditions = [eq(dataAccess.vault, filter.vault), gte(dataAccess.startedAt, since), JOURNAL_TOOLS];

  if (filter.connection) {
    conditions.push(eq(dataAccess.resource, filter.connection));
  }

  if (filter.agent) {
    conditions.push(eq(dataAccess.agentId, filter.agent));
  }

  if (filter.actor) {
    conditions.push(sameActor(filter.actor));
  }

  return db
    .select({ startedAt: dataAccess.startedAt, agentId: dataAccess.agentId, runId: dataAccess.runId, tool: dataAccess.tool, outcome: dataAccess.outcome, rows: dataAccess.rows, request: sql<string>`left(${dataAccess.request}, ${REQUEST_CHARS})` })
    .from(dataAccess)
    .where(and(...conditions))
    .orderBy(desc(dataAccess.startedAt), desc(dataAccess.id))
    .limit(filter.limit);
}
