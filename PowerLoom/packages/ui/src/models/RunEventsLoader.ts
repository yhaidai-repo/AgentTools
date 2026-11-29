import type { StoredTraceEvent } from "@agenttools/usage";

/** An app's server action that loads a run's events, scoped to the vault the page shows. */
export type RunEventsLoader = (runId: number) => Promise<StoredTraceEvent[]>;
