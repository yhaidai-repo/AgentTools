import type { StoredTraceEvent } from "./StoredTraceEvent";

/** The events a trace query asked for, and how many events matched it before offset and limit. */
export interface TracePage {
  events: StoredTraceEvent[];
  total: number;
}
