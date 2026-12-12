import type { TraceQuery } from "../models/TraceQuery";

// Parameters: run ids, sessionId, types, payloadName, toolNames, isError, afterSeq. A null parameter does not filter.
const MATCHING_EVENTS = `
FROM agent_usage.run_event
WHERE run_id = ANY($1::text[])
  AND ($2::text IS NULL OR payload ->> 'sessionId' = $2)
  AND ($3::text[] IS NULL OR type = ANY($3))
  AND ($4::text IS NULL OR payload ->> 'name' = $4)
  AND ($5::text[] IS NULL OR (type = 'tool_call' AND payload ->> 'name' = ANY($5)))
  AND ($6::text IS NULL OR payload ->> 'isError' = $6)
  AND ($7::int IS NULL OR seq > $7)
`;

export const TRACE_COUNT_SQL = `SELECT count(*) AS total ${MATCHING_EVENTS}`;

// The filters' parameters, then offset and limit (null: all). Several runs come in the order asked; one run by seq alone,
// which its primary key index serves.
export function tracePageSql(runCount: number): string {
  const order = runCount === 1 ? "seq" : "array_position($1::text[], run_id), seq";

  return `SELECT run_id, seq, at, type, payload ${MATCHING_EVENTS} ORDER BY ${order} OFFSET $8 LIMIT $9`;
}

// Parameter: run id. Each sub-agent (payload subAgentId) counts at the turns of its last event, as the run page reads them.
export const SUB_AGENT_TURNS_SQL = `
SELECT count(*) AS sub_agents, coalesce(sum(turns), 0) AS turns
FROM (
  SELECT DISTINCT ON (payload ->> 'subAgentId')
    CASE WHEN jsonb_typeof(payload -> 'turns') = 'number' THEN (payload ->> 'turns')::numeric END AS turns
  FROM agent_usage.run_event
  WHERE run_id = $1 AND type = 'sub_agent_turn'
  ORDER BY payload ->> 'subAgentId', seq DESC
) latest
`;

export function traceFilterParameters(query: TraceQuery, runIds: string[]): unknown[] {
  return [
    runIds,
    query.sessionId ?? null,
    query.types ?? null,
    query.payloadName ?? null,
    query.toolNames ?? null,
    query.isError === undefined ? null : String(query.isError),
    query.afterSeq ?? null,
  ];
}
