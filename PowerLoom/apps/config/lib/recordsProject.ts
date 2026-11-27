import type { PowerLoomClient } from "@powerloom/client";
import type { ActionResult } from "@powerloom/ui";
import { field } from "@/lib/formFields";
import { powerloom, powerloomResult } from "@/lib/powerloom";

// The project the approved problem-report records go into; null while PowerLoom isn't reachable, so the form is never shown empty over the real value.
export async function loadRecordsProject(client: PowerLoomClient = powerloom): Promise<string | null> {
  try {
    const { data } = await client.GET("/api/problem-reports/record-settings");

    return data ? data.project ?? "" : null;
  } catch {
    return null;
  }
}

export async function saveRecordsProject(form: FormData, client: PowerLoomClient = powerloom): Promise<ActionResult> {
  const saved = await client.PUT("/api/problem-reports/record-settings", { body: { project: field(form, "project") } });

  return powerloomResult(saved, "Saved.");
}
