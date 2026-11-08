import { dataAccess, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { ClaimFilter } from "./models/ClaimFilter";
import type { ClaimRow } from "./models/ClaimRow";
import { CLAIM_TOOL, RELEASE_TOOL } from "./sqlLocalConstants";

// The newest successful claim or release of a server since the cut (a refused one is logged as refused and does not count):
// that one row says whether the server is claimed now.
export function newestClaimRow(db: PowerLoomDb, filter: ClaimFilter): Promise<ClaimRow[]> {
  return db
    .select({ tool: dataAccess.tool, request: dataAccess.request })
    .from(dataAccess)
    .where(and(eq(dataAccess.vault, filter.vault), eq(dataAccess.resource, filter.instance), eq(dataAccess.outcome, "ok"), inArray(dataAccess.tool, [CLAIM_TOOL, RELEASE_TOOL]), gte(dataAccess.startedAt, filter.since)))
    .orderBy(desc(dataAccess.startedAt), desc(dataAccess.id))
    .limit(1);
}
