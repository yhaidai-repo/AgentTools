import type { UsageRecord } from "@agenttools/usage";
import { agentRun, localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, inArray, notInArray, type SQL, sql } from "drizzle-orm";
import type { VaultRunSpan } from "../models/VaultRunSpan";
import { JOB_STAGES } from "../runs";

// A run belongs to the vault of its task, or of its PBI when it has no task; an agent session's run (no task, no PBI) to the vault
// of the run that asked. The query must left-join local_item on the run's item and work_item on its PBI.
export function runInVault(vault: string): SQL {
  return sql`${runVaultSql} = ${vault}`;
}

const askerVault = sql`(select coalesce(asker_item.vault, asker_pbi.vault) from agent_run asker left join local_item asker_item on asker_item.id = asker.item_id left join work_item asker_pbi on asker_pbi.ado_id = asker.pbi_id where asker.id = ${agentRun.parentRunId})`;

const runVaultSql = sql<string | null>`coalesce(${localItem.vault}, ${workItem.vault}, ${askerVault})`;

// The vault's agent runs since `from` with the span each ran, from one query: the ids pick the usage records, the spans give the wall-clock time.
export async function vaultRunSpans(db: PowerLoomDb, from: Date, vault: string): Promise<VaultRunSpan[]> {
  return db
    .select({ id: agentRun.id, stage: agentRun.stage, startedAt: agentRun.startedAt, endedAt: agentRun.endedAt })
    .from(agentRun)
    .leftJoin(localItem, sql`${localItem.id} = ${agentRun.itemId}`)
    .leftJoin(workItem, sql`${workItem.adoId} = ${agentRun.pbiId}`)
    .where(and(runInVault(vault), gte(agentRun.startedAt, from), notInArray(agentRun.stage, JOB_STAGES)));
}

// The ids of the vault's agent runs since `from`, as usage records key them (text).
export async function vaultRunIds(db: PowerLoomDb, from: Date, vault: string): Promise<Set<string>> {
  const spans = await vaultRunSpans(db, from, vault);

  return new Set(spans.map((span) => String(span.id)));
}

// Whether the run is the vault's: a page or a file of a run of another vault is not found.
export async function isRunInVault(db: PowerLoomDb, runId: number, vault: string): Promise<boolean> {
  const rows = await db
    .select({ id: agentRun.id })
    .from(agentRun)
    .leftJoin(localItem, sql`${localItem.id} = ${agentRun.itemId}`)
    .leftJoin(workItem, sql`${workItem.adoId} = ${agentRun.pbiId}`)
    .where(and(eq(agentRun.id, runId), runInVault(vault)))
    .limit(1);

  return rows.length > 0;
}

// The vault a run belongs to, whichever vault is picked; null for a run that does not exist. For the page that tells a link to another vault's run where it lives.
export async function runVaultOf(db: PowerLoomDb, runId: number): Promise<string | null> {
  const [row] = await runVaultsOf(db, [runId]);

  return row?.vault ?? null;
}

// The same for several runs at once; a run that does not exist has no row.
export async function runVaultsOf(db: PowerLoomDb, runIds: number[]): Promise<{ id: number; vault: string | null }[]> {
  return db
    .select({ id: agentRun.id, vault: runVaultSql })
    .from(agentRun)
    .leftJoin(localItem, sql`${localItem.id} = ${agentRun.itemId}`)
    .leftJoin(workItem, sql`${workItem.adoId} = ${agentRun.pbiId}`)
    .where(inArray(agentRun.id, runIds));
}

// The newest runs of one agent in the vault, with how each ended.
export async function latestVaultRunsOfAgent(db: PowerLoomDb, vault: string, agentId: string, limit: number): Promise<{ id: number; startedAt: Date; outcome: string }[]> {
  return db
    .select({ id: agentRun.id, startedAt: agentRun.startedAt, outcome: agentRun.outcome })
    .from(agentRun)
    .leftJoin(localItem, sql`${localItem.id} = ${agentRun.itemId}`)
    .leftJoin(workItem, sql`${workItem.adoId} = ${agentRun.pbiId}`)
    .where(and(runInVault(vault), eq(agentRun.stage, agentId)))
    .orderBy(desc(agentRun.startedAt))
    .limit(limit);
}

// Usage records are keyed by run, so the vault's run ids pick its records.
export function inVaultRuns(records: UsageRecord[], runIds: Set<string>): UsageRecord[] {
  return records.filter((record) => runIds.has(record.runId));
}

// How the pages and the chat name a run.
export function runRef(id: number): string {
  return `RUN-${id}`;
}
