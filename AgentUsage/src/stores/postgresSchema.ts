// The module owns its schema, so it can share a database with its host app without clashing.
export const SCHEMA_SQL = `
CREATE SCHEMA IF NOT EXISTS agent_usage;

CREATE TABLE IF NOT EXISTS agent_usage.usage_record (
  run_id text PRIMARY KEY,
  labels jsonb NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  duration_ms integer NOT NULL,
  turns integer NOT NULL,
  outcome text NOT NULL,
  error text,
  input_tokens bigint NOT NULL,
  output_tokens bigint NOT NULL,
  cache_read_tokens bigint NOT NULL,
  cache_write_tokens bigint NOT NULL,
  cost_usd numeric(14, 6) NOT NULL,
  provider_cost_usd numeric(14, 6),
  models jsonb NOT NULL
);
ALTER TABLE agent_usage.usage_record ADD COLUMN IF NOT EXISTS subscription jsonb NOT NULL DEFAULT '[]';
ALTER TABLE agent_usage.usage_record ADD COLUMN IF NOT EXISTS accounting_complete boolean NOT NULL DEFAULT true;
ALTER TABLE agent_usage.usage_record ADD COLUMN IF NOT EXISTS budget_reservation_usd numeric(14, 6) CHECK (budget_reservation_usd > 0 AND budget_reservation_usd < 'Infinity'::numeric);
ALTER TABLE agent_usage.usage_record ADD COLUMN IF NOT EXISTS booked_cost_usd numeric(14, 6);
UPDATE agent_usage.usage_record SET cost_usd = provider_cost_usd WHERE provider_cost_usd > 0 AND accounting_complete AND booked_cost_usd IS NULL AND cost_usd <> provider_cost_usd;
CREATE INDEX IF NOT EXISTS usage_record_started_idx ON agent_usage.usage_record (started_at);
CREATE INDEX IF NOT EXISTS usage_record_labels_idx ON agent_usage.usage_record USING gin (labels);

CREATE TABLE IF NOT EXISTS agent_usage.run_event (
  run_id text NOT NULL,
  seq integer NOT NULL,
  at timestamptz NOT NULL,
  type text NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (run_id, seq)
);
CREATE INDEX IF NOT EXISTS run_event_at_idx ON agent_usage.run_event (at);
`;

// Parameters: from, labels. What a period's runs count for in a budget (budgetCost, in SQL): a run with a provider total at its
// cost; one without at its token cost, or its reservation if larger, or $0. "estimated" counts the runs without a provider total.
export const SPEND_SINCE_SQL = `
SELECT
  coalesce(sum(CASE WHEN accounting_complete THEN cost_usd ELSE greatest(cost_usd, coalesce(budget_reservation_usd, 0)) END), 0) AS cost,
  count(*) FILTER (WHERE NOT accounting_complete) AS estimated
FROM agent_usage.usage_record
WHERE started_at >= $1 AND labels @> $2
`;

// Parameter: from. SPEND_SINCE_SQL for every agent (labels.agent) at once.
export const SPEND_BY_AGENT_SINCE_SQL = `
SELECT
  labels ->> 'agent' AS agent,
  coalesce(sum(CASE WHEN accounting_complete THEN cost_usd ELSE greatest(cost_usd, coalesce(budget_reservation_usd, 0)) END), 0) AS cost,
  count(*) FILTER (WHERE NOT accounting_complete) AS estimated
FROM agent_usage.usage_record
WHERE started_at >= $1 AND labels ? 'agent'
GROUP BY 1
`;
