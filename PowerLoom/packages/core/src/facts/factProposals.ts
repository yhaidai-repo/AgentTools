import { sql, type SQL } from "drizzle-orm";

// The key of a fact proposal's data is the backend's ItemData.FactProposalKey.
const FACT_KEY = "fact";

/** Whether the item is a fact proposal: a question that carries the proposed fact in its data (never recognised by its title). */
export function isFactProposal(item: { kind: string; data?: unknown; isFactProposal?: boolean }): boolean {
  return item.isFactProposal === true || (item.kind === "question" && hasFactKey(item.data));
}

function hasFactKey(data: unknown): boolean {
  return typeof data === "object" && data !== null && FACT_KEY in data;
}

/** The same test in SQL, for the rows of the table named `alias` in the query. */
export function factProposalSql(alias: string): SQL {
  const table = sql.identifier(alias);

  return sql`(${table}.kind = 'question' and ${table}.data->'fact' is not null)`;
}
