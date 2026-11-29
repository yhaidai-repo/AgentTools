import type { components } from "@powerloom/client";
import type { ActionResult } from "@/models/ActionResult";
import { powerloom, powerloomResult } from "@/lib/powerloom";

export type UpdateStatus = components["schemas"]["UpdateStatus"];

// The self-update (user decision 2026-11-27): the host's updater checks the release branch and reports to PowerLoom; the
// popup reads where it stands. Null while PowerLoom isn't reachable (it restarts during an update).
export async function loadUpdateStatus(): Promise<UpdateStatus | null> {
  try {
    const { data } = await powerloom.GET("/api/update");

    return data ?? null;
  } catch {
    return null;
  }
}

// The updater's next check pulls the release branch and redeploys.
export async function requestUpdate(): Promise<{ result: ActionResult; status: UpdateStatus | null }> {
  const response = await powerloom.POST("/api/update/request");

  return { result: powerloomResult(response, "Update requested."), status: response.data ?? null };
}
