import type { PoolConfig } from "pg";
import type { DbOptions } from "./models/DbOptions";

const DEFAULT_POOL_MAX = 10;
const CONNECTION_TIMEOUT_MS = 10_000;
const DEFAULT_STATEMENT_TIMEOUT_MS = 60_000;

export function poolSettings(url: string, options: DbOptions = {}, env: NodeJS.ProcessEnv = process.env): PoolConfig {
  return {
    connectionString: url,
    max: poolMax(env.PG_POOL_MAX),
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: options.statementTimeoutMs ?? DEFAULT_STATEMENT_TIMEOUT_MS,
  };
}

function poolMax(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? "", 10);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_POOL_MAX;
}
