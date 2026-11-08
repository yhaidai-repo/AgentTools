import type { PowerLoomDb } from "@powerloom/db";
import { sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { RecordedQuery } from "./models/RecordedQuery";

// A database for tests that answers every select with rows the test chooses (from the query it was asked) and keeps each
// query's WHERE, GROUP BY, ORDER BY and LIMIT as SQL text, so a test can see that the filtering happens in the query.
export function fakeLogDb(answer: (query: RecordedQuery) => unknown[], queries: RecordedQuery[]): PowerLoomDb {
  const dialect = new PgDialect();
  const textOf = (part: unknown) => dialect.sqlToQuery(sql`${part}`).sql;

  return {
    select: () => {
      const query: RecordedQuery = { where: { sql: "", params: [] }, groupBy: [], orderBy: [], limit: undefined };
      const chain = {
        from: () => chain,
        where: (condition: SQL) => {
          query.where = dialect.sqlToQuery(condition);

          return chain;
        },
        groupBy: (...parts: unknown[]) => {
          query.groupBy = parts.map(textOf);

          return chain;
        },
        orderBy: (...parts: unknown[]) => {
          query.orderBy = parts.map(textOf);

          return chain;
        },
        limit: (limit: number) => {
          query.limit = limit;

          return chain;
        },
        then: (resolve: (rows: unknown[]) => unknown, reject: (reason: unknown) => unknown) => {
          queries.push(query);

          return Promise.resolve(answer(query)).then(resolve, reject);
        },
      };

      return chain;
    },
  } as unknown as PowerLoomDb;
}
