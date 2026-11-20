import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { SandboxAnswer, SandboxClient } from "@powerloom/sandbox";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import type { DocsVault } from "../models/DocsVault";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { fakeLogDb } from "./fakeLogDb";
import type { RecordedQuery } from "./models/RecordedQuery";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { createSqlLocalTools } from "./sqlLocalTools";

export const SA_PASSWORD = "Zx9qLmPw4RtVb7nK2sD8fHjA6cYe3GuT";
export const NOW = new Date("2026-11-08T12:00:00Z");
export const TEST_MEMORY_MB = 6144;
export const context: OutsideAccessContext = { vault: "work", agentId: "data-fixer", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
export const granted = { capabilities: { integrations: { sqlLocalAdmin: true } } } as unknown as AgentDefinition;
export const notGranted = { capabilities: { integrations: { localSql: true } } } as unknown as AgentDefinition;

export const instance = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", port: 1433, user: "sa", password: SA_PASSWORD, state: "running", hostPort: 14330 };

export function ok<T>(value: T): SandboxAnswer<T> {
  return { ok: true, value };
}

export function failed(message: string, failure: "failed" | "refused" | "denied" = "failed"): SandboxAnswer<never> {
  return { ok: false, message, failure };
}

export function fakeVault(files: Record<string, string>): DocsVault {
  return {
    readNote: async (path) => files[path] ?? null,
    writeNote: async () => {},
    createNote: async () => {},
    trashNote: async () => {},
    deleteDraft: async () => {},
  };
}

export interface ClientCall {
  method: string;
  args: unknown[];
}

// A sandbox client that answers each method as told (the empty list or null for one not told) and remembers every call.
export function fakeClient(answers: Record<string, SandboxAnswer<unknown>>, calls: ClientCall[]): SandboxClient {
  const methods = ["listSql", "sqlConnection", "provisionSql", "publishSqlPort", "loadSql", "createSqlBackup", "listSqlBackups", "restoreSql", "resetSql", "removeSql"];
  const client: Record<string, unknown> = {};

  for (const method of methods) {
    client[method] = async (...args: unknown[]) => {
      calls.push({ method, args });

      return answers[method] ?? ok(method.startsWith("list") ? [] : null);
    };
  }

  return client as unknown as SandboxClient;
}

export interface Fetched {
  url: string;
  method: string | undefined;
  body: string;
}

export interface Kit {
  env: SqlLocalEnvironment;
  entries: DataAccessEntry[];
  calls: ClientCall[];
  fetched: Fetched[];
  tools: ToolDefinition<any>[];
  /** Every select the data access log was asked. */
  queries: RecordedQuery[];
}

export interface KitOptions {
  answers?: Record<string, SandboxAnswer<unknown>>;
  files?: Record<string, string>;
  localSqlOn?: boolean;
  /** The vault's Local SQL connections as the backend has them now. */
  localConnections?: { name: string; server: string; hostPort?: number; enabled?: boolean }[];
  registrationStatus?: number;
  registrationBody?: string;
  deps?: Partial<AgentDeps>;
  /** Who calls: the default is agent data-fixer, run 7, owner powerloom-run-7. */
  caller?: Partial<OutsideAccessContext>;
  /** What the data access log answers a select with; none by default. */
  logRows?: (query: RecordedQuery) => unknown[];
  now?: Date;
}

// Deps with a fake sandbox client, vault and data access log, and the tools built on them.
export function kit(options: KitOptions = {}): Kit {
  const entries: DataAccessEntry[] = [];
  const calls: ClientCall[] = [];
  const fetched: Fetched[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    fetched.push({ url, method: init.method, body: String(init.body) });

    return new Response(options.registrationBody ?? "{}", { status: options.registrationStatus ?? 200 });
  }) as unknown as typeof fetch;
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } };
  const requests = { request: async () => ({ id: "HT-1-001", created: true }) };
  const sandbox = { client: fakeClient(options.answers ?? {}, calls), url: "http://sandbox:3300", feeds: [], packageHosts: [], image: "", packageCache: "work", buildCommands: [] };
  const queries: RecordedQuery[] = [];
  const caller = { ...context, ...options.caller };
  const deps = { outside: { log, requests }, sandbox, docsVault: fakeVault(options.files ?? {}), powerloomUrl: "http://powerloom:8080", sql: null, localSql: null, db: fakeLogDb(options.logRows ?? (() => []), queries), ...options.deps } as unknown as AgentDeps;
  const connections = (options.localConnections ?? []).map((connection) => ({ database: "", connectionString: "", enabled: true, ...connection }));
  const sqlLocalOptions = { fetcher, readLocalSql: async () => ({ enabled: options.localSqlOn ?? true, connections }), readMemoryMb: async () => TEST_MEMORY_MB, now: () => options.now ?? NOW, activityWindowMinutes: 15 };
  const tools = createSqlLocalTools(deps, granted, caller, sqlLocalOptions);
  const env: SqlLocalEnvironment = { deps, access: sandbox as unknown as SqlLocalEnvironment["access"], context: caller, options: sqlLocalOptions };

  return { env, entries, calls, fetched, tools, queries };
}

export function toolNamed(tools: ToolDefinition<any>[], name: string): ToolDefinition<any> {
  const tool = tools.find((candidate) => candidate.name === name);

  if (!tool) {
    throw new Error(`no tool ${name}`);
  }

  return tool;
}
