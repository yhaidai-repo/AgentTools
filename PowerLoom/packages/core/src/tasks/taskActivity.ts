import { sql, type SQL } from "drizzle-orm";

/** The newest start or end of any run of the task; null without runs. Written against the outer "local_item" row. */
export function lastRunAt(): SQL<string | null> {
  return sql<string | null>`(SELECT max(greatest(r.started_at, r.ended_at)) FROM agent_run r WHERE r.item_id = "local_item"."id")`;
}
