import { loadRunningRunIds } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

// The ids of the runs in progress in the selected vault; every app's RunWatch polls it.
export async function runningRunsResponse(db: PowerLoomDb, vault: string | null): Promise<Response> {
  const ids = vault ? await loadRunningRunIds(db, vault) : [];

  return Response.json({ ids }, { headers: { "Cache-Control": "no-store" } });
}
