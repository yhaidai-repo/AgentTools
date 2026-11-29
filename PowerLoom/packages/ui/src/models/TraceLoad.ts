import type { StoredTraceEvent } from "@agenttools/usage";

/** How loading a run's trace ended: its events, or a failure the reader can retry. */
export type TraceLoad = { status: "loaded"; events: StoredTraceEvent[] } | { status: "failed" };
