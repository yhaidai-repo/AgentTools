// One select a test database was asked, with its SQL rendered by Drizzle's PostgreSQL dialect.
export interface RecordedQuery {
  where: { sql: string; params: unknown[] };
  groupBy: string[];
  orderBy: string[];
  limit: number | undefined;
}
