import { dataAccess } from "@powerloom/db";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { Actor } from "./models/Actor";

// The data access log rows of one actor: the same agent id and the same run id (no run for a chat). The run id is compared
// with IS NOT DISTINCT FROM so that a row without one is "not this run" instead of unknown: with `=` the NOT of this
// condition would leave out the same agent's chat rows for a caller that has a run.
export function sameActor(actor: Actor): SQL {
  const run = actor.runId === null ? isNull(dataAccess.runId) : sql`${dataAccess.runId} is not distinct from ${actor.runId}`;

  return and(eq(dataAccess.agentId, actor.agentId), run)!;
}
