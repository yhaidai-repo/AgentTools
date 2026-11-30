import { dataAccess, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, gte, max } from "drizzle-orm";
import type { SkillUsage } from "@/app/agents/skills/models/SkillUsage";

interface AgentLoads {
  name: string;
  agentId: string;
  loads: number;
  lastLoadedAt: Date | null;
}

// Each skill's loads in the vault since the period's start, by name, and the agents that made them: the data access log's
// calls of kind "skills", in one query grouped by skill and agent.
export async function loadSkillUsage(db: PowerLoomDb, vault: string, since: Date): Promise<Map<string, SkillUsage>> {
  const rows = await db
    .select({ name: dataAccess.resource, agentId: dataAccess.agentId, loads: count(), lastLoadedAt: max(dataAccess.startedAt) })
    .from(dataAccess)
    .where(and(eq(dataAccess.vault, vault), eq(dataAccess.kind, "skills"), gte(dataAccess.startedAt, since)))
    .groupBy(dataAccess.resource, dataAccess.agentId);

  return rows.reduce(addAgentLoads, new Map<string, SkillUsage>());
}

function addAgentLoads(usage: Map<string, SkillUsage>, row: AgentLoads): Map<string, SkillUsage> {
  const known = usage.get(row.name);

  usage.set(row.name, {
    loads: (known?.loads ?? 0) + row.loads,
    lastLoadedAt: latestOf(known?.lastLoadedAt ?? null, row.lastLoadedAt),
    loaders: [...(known?.loaders ?? []), row.agentId],
  });

  return usage;
}

function latestOf(a: Date | null, b: Date | null): Date | null {
  return a && b ? (a > b ? a : b) : (a ?? b);
}
