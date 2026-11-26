import type { UsageStore } from "@agenttools/usage";
import { loadRunExport } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

// "Download" on the run page: the whole run as RUN-<id>.json (its input, outcome, task, usage, uncut trace and what was
// logged about it), to save and share instead of screenshots. A run of another vault is not found, as on its page.
// Shared by every app's run page (KI-025).
export async function runExportResponse(db: PowerLoomDb, usage: UsageStore, vault: string | null, runId: number): Promise<Response> {
  const exported = vault && Number.isInteger(runId) ? await loadRunExport(db, usage, runId, vault) : null;

  if (!exported) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(JSON.stringify(exported, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="RUN-${runId}.json"`,
    },
  });
}
