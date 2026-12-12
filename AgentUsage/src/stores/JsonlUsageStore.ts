import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { StoredTraceEvent } from "../models/StoredTraceEvent";
import type { SubAgentTurnTotals } from "../models/SubAgentTurnTotals";
import type { TracePage } from "../models/TracePage";
import type { TraceQuery } from "../models/TraceQuery";
import type { UsageLabels } from "../models/UsageLabels";
import type { UsageQuery } from "../models/UsageQuery";
import type { UsageRecord } from "../models/UsageRecord";
import type { UsageStore } from "../models/UsageStore";
import type { SubscriptionUsage } from "../models/SubscriptionUsage";
import type { UsageSpend } from "../models/UsageSpend";
import type { UsageTotals } from "../models/UsageTotals";
import { inQuery, labelsMatch, totalsOf } from "./aggregate";
import { matchesTraceQuery } from "./traceMatch";
import { budgetCost } from "../budgetCost";

const RECORDS_FILE = "usage.jsonl";
const TRACE_FILE = "trace.jsonl";

// File store for tools without a database: one JSON object per line. Fine for small volumes.
export class JsonlUsageStore implements UsageStore {
  constructor(private readonly folder: string) {}

  async saveRecord(record: UsageRecord): Promise<void> {
    await this.append(RECORDS_FILE, [record]);
  }

  async appendTrace(events: StoredTraceEvent[]): Promise<void> {
    await this.append(TRACE_FILE, events);
  }

  async costSince(from: Date, match: UsageLabels): Promise<number> {
    return (await this.spendSince(from, match)).costUsd;
  }

  async spendSince(from: Date, match: UsageLabels): Promise<UsageSpend> {
    const records = (await this.readRecords()).filter((record) => record.startedAt >= from && labelsMatch(record.labels, match));

    return { costUsd: records.reduce((total, record) => total + budgetCost(record), 0), estimatedRuns: records.filter((record) => record.accountingComplete === false).length };
  }

  async spendByAgentSince(from: Date): Promise<Map<string, UsageSpend>> {
    const agents = new Set((await this.readRecords()).filter((record) => record.startedAt >= from && record.labels.agent !== undefined).map((record) => record.labels.agent));

    return new Map(await Promise.all([...agents].map(async (agent) => [agent, await this.spendSince(from, { agent })] as const)));
  }

  async latestSubscription(provider: string, from: Date): Promise<SubscriptionUsage[]> {
    const runs = (await this.readRecords()).filter((record) => record.endedAt >= from && record.subscription.some((usage) => usage.provider === provider));
    const latest = runs.reduce<UsageRecord | null>((newest, record) => (newest === null || record.endedAt > newest.endedAt ? record : newest), null);

    return latest?.subscription.filter((usage) => usage.provider === provider) ?? [];
  }

  async totals(query: UsageQuery, groupBy: string): Promise<UsageTotals[]> {
    return totalsOf((await this.readRecords()).filter((record) => inQuery(record, query)), groupBy);
  }

  async records(query: UsageQuery, limit?: number): Promise<UsageRecord[]> {
    const ids = query.runIds === undefined ? null : new Set(query.runIds);
    const matching = (await this.readRecords()).filter((record) => inQuery(record, { ...query, runIds: undefined }) && (ids === null || ids.has(record.runId)));

    matching.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime() || (a.runId < b.runId ? 1 : a.runId > b.runId ? -1 : 0));
    return limit === undefined ? matching : matching.slice(0, limit);
  }

  async trace(runId: string, sessionId?: string): Promise<StoredTraceEvent[]> {
    const events = await this.readLines<StoredTraceEvent>(TRACE_FILE);
    const matching = events.filter((event) => event.runId === runId && (sessionId === undefined || event.payload.sessionId === sessionId));

    return matching.map((event) => ({ ...event, at: new Date(event.at) }));
  }

  async traceQuery(query: TraceQuery): Promise<TracePage> {
    const events = (await this.readLines<StoredTraceEvent>(TRACE_FILE)).map((event) => ({ ...event, at: new Date(event.at) }));
    const matching = [...new Set(query.runIds)].flatMap((runId) => events.filter((event) => event.runId === runId && matchesTraceQuery(event, query)).sort((a, b) => a.seq - b.seq));
    const start = query.offset ?? 0;

    return { events: matching.slice(start, query.limit === undefined ? undefined : start + query.limit), total: matching.length };
  }

  async subAgentTurns(runId: string): Promise<SubAgentTurnTotals> {
    const events = await this.readLines<StoredTraceEvent>(TRACE_FILE);
    const latest = new Map<string, number>();

    events
      .filter((event) => event.runId === runId && event.type === "sub_agent_turn")
      .sort((a, b) => a.seq - b.seq)
      .forEach((event) => latest.set(String(event.payload.subAgentId), Number(event.payload.turns)));

    return { subAgents: latest.size, turns: [...latest.values()].reduce((total, turns) => total + turns, 0) };
  }

  private async readRecords(): Promise<UsageRecord[]> {
    const records = await this.readLines<UsageRecord>(RECORDS_FILE);

    return records.map((record) => ({ ...record, startedAt: new Date(record.startedAt), endedAt: new Date(record.endedAt), subscription: record.subscription ?? [] }));
  }

  private async readLines<T>(file: string): Promise<T[]> {
    const text = await readFile(join(this.folder, file), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });

    return text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as T);
  }

  private async append(file: string, items: object[]): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    await appendFile(join(this.folder, file), items.map((item) => JSON.stringify(item) + "\n").join(""), "utf8");
  }
}
