import { statusHistory, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq } from "drizzle-orm";
import type { PbiStarter } from "../models/PbiStarter";

const AGENT_PREFIX = "agent:";

const PERSON_AND_SYNC_LABELS: Record<string, string> = {
  sync: "Sync from ADO",
  human: "You",
};

// Who started the PBI: the actor of its first status change, which creating it writes. Null when nothing stored says so.
export async function pbiCreatedBy(db: PowerLoomDb, adoId: number): Promise<PbiStarter | null> {
  const [first] = await db
    .select({ actor: statusHistory.actor, runId: statusHistory.runId })
    .from(statusHistory)
    .where(and(eq(statusHistory.entityKind, "pbi"), eq(statusHistory.entityId, String(adoId))))
    .orderBy(asc(statusHistory.at), asc(statusHistory.id))
    .limit(1);

  return first ? pbiStarterOf(first.actor, first.runId) : null;
}

export function pbiStarterOf(actor: string, runId: number | null): PbiStarter | null {
  if (actor.startsWith(AGENT_PREFIX)) {
    return { label: actor.slice(AGENT_PREFIX.length), runId };
  }

  const label = PERSON_AND_SYNC_LABELS[actor];

  return label ? { label, runId: null } : null;
}
