import { sql, type SQL } from "drizzle-orm";

/** Whether a row is a fact proposal (isFactProposal) in SQL, for the rows of the table named `alias` in the query. */
export function factProposalSql(alias: string): SQL {
  const table = sql.identifier(alias);

  return sql`(${table}.kind = 'question' and ${table}.data->'fact' is not null)`;
}
