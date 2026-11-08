import { newestClaimRow } from "./claimQuery";
import { parseClaimRequest } from "./claimRequest";
import { minutesAfter, minutesBefore } from "./minutes";
import type { ActiveClaim } from "./models/ActiveClaim";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { CLAIM_TOOL, MAX_CLAIM_MINUTES } from "./sqlLocalConstants";

// The claim that holds a server now, or null: the newest claim or release row decides, a release ends it and so does
// its `until`. No claim lasts longer than MAX_CLAIM_MINUTES, so the query looks back no further.
export async function activeClaim(env: SqlLocalEnvironment, instance: string): Promise<ActiveClaim | null> {
  const now = env.options.now();
  const rows = await newestClaimRow(env.deps.db, { vault: env.context.vault, instance, since: minutesBefore(now, MAX_CLAIM_MINUTES + 1) });
  const claim = rows[0]?.tool === CLAIM_TOOL ? parseClaimRequest(rows[0].request) : null;

  return claim && claim.until > now ? { owner: claim.owner, until: claim.until, note: claim.note } : null;
}

export function claimEnd(now: Date, minutes: number): Date {
  return new Date(Math.floor(minutesAfter(now, minutes).getTime() / 1000) * 1000);
}
