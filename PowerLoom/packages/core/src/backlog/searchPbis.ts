import { workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import type { PbiChoice } from "../models/PbiChoice";
import { parsePbiReference } from "../pbiAdmin";

/** How many matches a picker lists. */
export const PBI_CHOICE_LIMIT = 10;

// The vault's PBIs whose title holds the text (any case) or, for a number, whose id starts with it, newest change first, at most `limit`:
// the database filters, sorts and cuts. Blank text lists the latest ones.
export async function searchPbis(db: PowerLoomDb, vault: string, text: string, limit: number): Promise<PbiChoice[]> {
  return db
    .select({ id: workItem.adoId, title: workItem.title })
    .from(workItem)
    .where(and(eq(workItem.vault, vault), matchesText(text)))
    .orderBy(desc(sql`coalesce(${workItem.adoChangedAt}, ${workItem.createdAt})`), desc(workItem.adoId))
    .limit(limit);
}

/** The text as a LIKE pattern that holds it literally, without a leading #; a pasted PBI link or PBI-123 searches its id; null for blank text. */
export function pbiSearchPattern(text: string): string | null {
  const needle = String(parsePbiReference(text) ?? text.trim().replace(/^#/, ""));

  return needle === "" ? null : `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
}

function matchesText(text: string): SQL | undefined {
  const pattern = pbiSearchPattern(text);

  if (pattern === null) {
    return undefined;
  }

  const byTitle = ilike(workItem.title, pattern);
  const idStart = pbiIdStartPattern(text);

  return idStart === null ? byTitle : or(byTitle, sql`${workItem.adoId}::text like ${idStart}`);
}

/** The LIKE pattern for ids starting with the text, only when the text is a number (#102, PBI-102, a pasted link): words never name an id. */
export function pbiIdStartPattern(text: string): string | null {
  const needle = String(parsePbiReference(text) ?? text.trim().replace(/^#/, ""));

  return /^\d+$/.test(needle) ? `${needle}%` : null;
}
