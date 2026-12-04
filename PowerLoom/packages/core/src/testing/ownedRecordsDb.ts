import { vault, type PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

const dialect = new PgDialect();

/**
 * A database for the vault checks: an ownership query (one that ends in limit(1)) finds a record when its condition
 * names the record's id and its owner's vault, as `owners` maps them (id → vault); the vault table holds the
 * `activeVaults`, and every other query reads `rows`.
 */
export function ownedRecordsDb(owners: Record<string, string>, rows: unknown[] = [], activeVaults: string[] = []): PowerLoomDb {
  return { select: () => queryOf(owners, rows, activeVaults.map((name) => ({ name, removedAt: null }))) } as unknown as PowerLoomDb;
}

function queryOf(owners: Record<string, string>, rows: unknown[], vaultRows: unknown[]): Record<string, unknown> {
  let params: string[] = [];
  let read = rows;
  const query: Record<string, unknown> = {};

  for (const step of ["leftJoin", "innerJoin", "orderBy"]) {
    query[step] = () => query;
  }

  query.from = (table: unknown) => {
    read = table === vault ? vaultRows : rows;

    return query;
  };

  query.where = (condition: SQL | undefined) => {
    params = condition ? dialect.sqlToQuery(condition).params.map(String) : [];

    return query;
  };
  query.limit = async () => ownedIds(owners, params).map((id) => ({ id }));
  query.then = (resolve: (found: unknown[]) => unknown) => resolve(read);

  return query;
}

function ownedIds(owners: Record<string, string>, params: string[]): string[] {
  return Object.entries(owners).filter(([id, vault]) => params.includes(id) && params.includes(vault)).map(([id]) => id);
}
