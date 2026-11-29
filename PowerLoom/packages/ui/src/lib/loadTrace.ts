import type { RunEventsLoader } from "../models/RunEventsLoader";
import type { TraceLoad } from "../models/TraceLoad";

/** Loads a run's trace; a loader that throws is a failed load, not an unhandled rejection. */
export async function loadTrace(load: RunEventsLoader, runId: number): Promise<TraceLoad> {
  try {
    return { status: "loaded", events: await load(runId) };
  } catch {
    return { status: "failed" };
  }
}
