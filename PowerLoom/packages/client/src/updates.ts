import type { UpdateRequestAnswer, UpdateStatus } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { problemDetail } from "./powerloomFailure";

const UNREACHABLE = "PowerLoom can't be reached. Try again in a moment.";

// The self-update (user decision 2026-11-27): the host's updater checks the release branch and reports to PowerLoom; the
// popup of every app reads where it stands. Null while PowerLoom isn't reachable (it restarts during an update).
export async function loadUpdateStatus(powerloom: PowerLoomClient): Promise<UpdateStatus | null> {
  try {
    const { data } = await powerloom.GET("/api/update");

    return data ?? null;
  } catch {
    return null;
  }
}

// Update in the popup: the updater's next check pulls the release branch and redeploys. `install`: the names of the new choices the
// user ticked, which the updater applies first (the API refuses a name that was not offered).
export async function requestUpdate(powerloom: PowerLoomClient, install: string[] = []): Promise<UpdateRequestAnswer> {
  try {
    const { data, error, response } = await powerloom.POST("/api/update/request", { body: { install } });

    return response.ok ? { ok: true, message: "Update requested.", status: data ?? null } : { ok: false, message: problemDetail(error, response), status: null };
  } catch {
    return { ok: false, message: UNREACHABLE, status: null };
  }
}

// "Got it" on the edits a deploy replaced: PowerLoom stops listing them. Null when PowerLoom can't be reached.
export async function dismissReplacedEdits(powerloom: PowerLoomClient): Promise<UpdateStatus | null> {
  try {
    const { data } = await powerloom.POST("/api/update/replaced-edits/dismiss");

    return data ?? null;
  } catch {
    return null;
  }
}
