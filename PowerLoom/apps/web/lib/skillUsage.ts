import { dataAccess, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, gte, max } from "drizzle-orm";
import type { SkillUsage } from "@/app/agents/skills/models/SkillUsage";

// Each skill's loads in the vault since the period's start, by name: the data access log's calls of kind "skills".
export async function loadSkillUsage(db: PowerLoomDb, vault: string, since: Date): Promise<Map<string, SkillUsage>> {
  const rows = await db
    .select({ name: dataAccess.resource, loads: count(), lastLoadedAt: max(dataAccess.startedAt) })
    .from(dataAccess)
    .where(and(eq(dataAccess.vault, vault), eq(dataAccess.kind, "skills"), gte(dataAccess.startedAt, since)))
    .groupBy(dataAccess.resource);

  return new Map(rows.map(({ name, loads, lastLoadedAt }) => [name, { loads, lastLoadedAt }]));
}
