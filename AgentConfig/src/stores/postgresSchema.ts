// Own schema, so the module can share a database with its host app.
export const SCHEMA_SQL = `
CREATE SCHEMA IF NOT EXISTS agent_config;

CREATE TABLE IF NOT EXISTS agent_config.agent (
  id text PRIMARY KEY,
  definition jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_config.global (
  id smallint PRIMARY KEY CHECK (id = 1),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`;

export const CHANGE_CHANNEL = "agent_config_changed";

// The global settings row written by anything but a provider hold: the saved settings replace the stored ones except
// `providerLimits`, which stays as stored. A pause, budget or framework save is made from settings read earlier, so
// writing its copy of the limits back would undo a hold made meanwhile.
export const WRITE_GLOBAL_SQL = `
INSERT INTO agent_config.global (id, value) VALUES (1, $1::jsonb)
ON CONFLICT (id) DO UPDATE SET
  value = (excluded.value - 'providerLimits') || jsonb_build_object('providerLimits', coalesce(agent_config.global.value -> 'providerLimits', '{}'::jsonb)),
  updated_at = now()
`;

// Parameters: provider, the limit as JSON, its `until`, and the whole default settings (for a database with no row yet).
// In the one statement: the hold that lasts longer stays (a stored `until` that is not a time counts as ended), holds that
// have ended are dropped, and every other setting in the row is left as it is.
export const HOLD_PROVIDER_SQL = `
INSERT INTO agent_config.global (id, value) VALUES (1, $4::jsonb)
ON CONFLICT (id) DO UPDATE SET
  value = jsonb_set(
    agent_config.global.value,
    '{providerLimits}',
    coalesce((
      SELECT jsonb_object_agg(held.key, held.value)
      FROM jsonb_each(coalesce(agent_config.global.value -> 'providerLimits', '{}'::jsonb)) AS held
      WHERE held.key <> $1::text
        AND CASE WHEN pg_input_is_valid(held.value ->> 'until', 'timestamptz') THEN (held.value ->> 'until')::timestamptz > now() ELSE false END
    ), '{}'::jsonb) || CASE
      WHEN CASE WHEN pg_input_is_valid(agent_config.global.value -> 'providerLimits' -> ($1::text) ->> 'until', 'timestamptz')
                THEN (agent_config.global.value -> 'providerLimits' -> ($1::text) ->> 'until')::timestamptz >= $3::timestamptz ELSE false END
        THEN jsonb_build_object($1::text, agent_config.global.value -> 'providerLimits' -> ($1::text))
      ELSE jsonb_build_object($1::text, $2::jsonb)
    END),
  updated_at = now()
`;

// Parameter: the provider whose hold ends, or null for all of them.
export const CLEAR_PROVIDER_LIMITS_SQL = `
UPDATE agent_config.global
SET value = jsonb_set(value, '{providerLimits}', CASE WHEN $1::text IS NULL THEN '{}'::jsonb ELSE coalesce(value -> 'providerLimits', '{}'::jsonb) - $1::text END), updated_at = now()
WHERE id = 1
`;
