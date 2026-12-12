import type { StoredTraceEvent } from "../models/StoredTraceEvent";
import type { TraceQuery } from "../models/TraceQuery";

export function matchesTraceQuery(event: StoredTraceEvent, query: TraceQuery): boolean {
  return matchesEvent(event, query) && matchesPayload(event, query);
}

function matchesEvent(event: StoredTraceEvent, query: TraceQuery): boolean {
  return (query.types === undefined || query.types.includes(event.type)) && (query.afterSeq === undefined || event.seq > query.afterSeq);
}

function matchesPayload(event: StoredTraceEvent, query: TraceQuery): boolean {
  const { payload } = event;

  return (query.sessionId === undefined || payload.sessionId === query.sessionId)
    && (query.payloadName === undefined || payload.name === query.payloadName)
    && (query.toolNames === undefined || (event.type === "tool_call" && query.toolNames.includes(String(payload.name))))
    && (query.isError === undefined || payload.isError === query.isError);
}
