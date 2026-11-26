"use server";

import type { StoredTraceEvent } from "@agenttools/usage";
import { loadRunEventsIn } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { getUsageStore } from "@/lib/usage";

export async function loadRunEvents(runId: number, sessionId?: string): Promise<StoredTraceEvent[]> {
  return loadRunEventsIn(getDb(), getUsageStore(), await currentVault(), runId, sessionId);
}
