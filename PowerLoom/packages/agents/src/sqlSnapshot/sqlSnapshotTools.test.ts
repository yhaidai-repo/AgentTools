import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import { createSqlSnapshotTools } from "./sqlSnapshotTools";

const context = { vault: "demo-vault", agentId: "research", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const on = { capabilities: { integrations: { sqlLocalAdmin: true } } } as unknown as AgentDefinition;
const connection = { name: "dev", server: "db01", database: "App", connectionString: "Server=db01;Database=App", enabled: true };

function fakeDeps(notes: Record<string, string>, options: { writable?: boolean; connections?: unknown[] } = {}): { deps: AgentDeps; entries: DataAccessEntry[] } {
  const entries: DataAccessEntry[] = [];
  const docsVault = options.writable === false ? null : { readNote: async (path: string) => notes[path] ?? null, writeNote: async () => undefined, deleteDraft: async () => undefined };
  const deps = {
    outside: { log: { record: async (entry: DataAccessEntry) => { entries.push(entry); } }, requests: { request: async () => ({ id: "HT-1-001", created: true }) } },
    sql: { reader: {}, connections: options.connections ?? [connection] },
    docsVault,
  } as unknown as AgentDeps;

  return { deps, entries };
}

describe("createSqlSnapshotTools", () => {
  it("offers the plan and the export to an agent with the switch, a Read SQL connection and a writable vault", () => {
    const { deps } = fakeDeps({});

    assert.deepEqual(createSqlSnapshotTools(deps, on, context).map((tool) => tool.name), ["sql_snapshot_plan", "sql_snapshot_export"]);
  });

  it("gives nothing without the switch, without a connection or where the vault can't be written", () => {
    const off = { capabilities: { integrations: {} } } as unknown as AgentDefinition;

    assert.deepEqual(createSqlSnapshotTools(fakeDeps({}).deps, off, context), []);
    assert.deepEqual(createSqlSnapshotTools(fakeDeps({}, { connections: [] }).deps, on, context), []);
    assert.deepEqual(createSqlSnapshotTools(fakeDeps({}, { writable: false }).deps, on, context), []);
  });

  it("refuses a manifest that is missing or invalid before it connects, and logs the call as refused", async () => {
    const { deps, entries } = fakeDeps({ "p/bad.json": "{ nope" });
    const plan = createSqlSnapshotTools(deps, on, context)[0];

    const missing = await plan.handler({ connection: "dev", manifest: "p/none.json" });
    const invalid = await plan.handler({ connection: "dev", manifest: "p/bad.json" });

    assert.equal(missing.isError, true);
    assert.match(missing.text, /no manifest at p\/none\.json/);
    assert.match(invalid.text, /not valid JSON/);
    assert.deepEqual(entries.map((entry) => entry.outcome), ["refused", "refused"]);
  });
});
