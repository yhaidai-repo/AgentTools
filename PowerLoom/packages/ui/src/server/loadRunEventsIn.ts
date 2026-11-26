import type { StoredTraceEvent, UsageStore } from "@agenttools/usage";
import { loadRun } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

// A large trace loads session by session (the run page ships only its main session's events): one sub-session's events
// when it is opened or picked, or the whole trace for the flat view. A run of another vault has none, as its page is not
// found. Shared by every app's run page (KI-025).
export async function loadRunEventsIn(db: PowerLoomDb, usage: UsageStore, vault: string | null, runId: number, sessionId?: string): Promise<StoredTraceEvent[]> {
  const found = vault && Number.isInteger(runId) ? await loadRun(db, runId, vault) : null;

  if (!found) {
    return [];
  }

  return usage.trace(String(runId), sessionId);
}
