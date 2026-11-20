import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { exportSnapshot, generateSchemaScripts, planReport, planSnapshot, schemaFingerprint, SnapshotSource, snapshotFiles, type SnapshotManifest } from "@powerloom/sql";
import { z } from "zod";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "../sqlLocal/sqlLocalIntegration";
import { connectionString, databaseInput, isGranted, resourceOf } from "../sqlTools";
import { driftSection, latestExportPath, latestExportText, readLatestExport } from "./latestExport";
import { parseManifest } from "./manifestFile";
import type { SnapshotToolInput } from "./models/SnapshotToolInput";
import type { SnapshotToolSpec } from "./models/SnapshotToolSpec";
import { snapshotFolder } from "./snapshotFolder";

const manifestInput = z.string().trim().min(1).describe("The manifest's path in the vault (a JSON file), e.g. my-project/sql-snapshot/app.snapshot.json");

// The snapshot tools (user decision 2026-11-07), part of the Local SQL (provision and back up) grant since 2026-11-11, so an
// agent with that grant switched on in its Config gets them while its vault's Read SQL has a connection and the vault is
// writable. They read the source through a Read SQL connection, with
// SqlReader's read-only guards but without the chat reader's row cap, and write only into the vault's snapshot folder.
// Every call goes to the data access log.
export function createSqlSnapshotTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  if (!isGranted(agent, SQL_LOCAL_ADMIN_INTEGRATION) || !deps.sql || deps.sql.connections.length === 0 || !deps.docsVault) {
    return [];
  }

  const names = deps.sql.connections.map((connection) => connection.name) as [string, ...string[]];
  const connection = z.enum(names).describe(`The server to snapshot, one of the vault's Read SQL connections: ${names.join(", ")}`);

  return [planTool(deps, context, connection), exportTool(deps, context, connection)];
}

function planTool(deps: AgentDeps, context: OutsideAccessContext, connection: z.ZodEnum<Record<string, string>>) {
  return snapshotTool(deps, context, {
    name: "sql_snapshot_plan",
    annotations: { readOnly: true },
    description: "Dry run of a SQL snapshot: reads the source's catalogue and counts, per table, the rows the manifest would copy (foreign keys, filters, exclusions and scrub rules applied). Writes nothing. Reports tables, rows, columns that look like secrets and have no scrub rule (these block an export) and personal data that would be copied as it is. Run it before sql_snapshot_export and after every manifest edit.",
    connection,
    run: (input, manifest) => withSource(deps, input, (source) => planResult(deps, manifest, source)),
  });
}

function exportTool(deps: AgentDeps, context: OutsideAccessContext, connection: z.ZodEnum<Record<string, string>>) {
  return snapshotTool(deps, context, {
    name: "sql_snapshot_export",
    annotations: { readOnly: false },
    description: "Export a SQL snapshot of the manifest into the vault's .sql-snapshots folder: the full schema of every table, procedure, function and trigger, and the rows the manifest keeps (scrub rules applied on the source, so a scrubbed value never leaves it). Refuses while the plan has errors. Writes a new folder per export (01-schema-pre.sql, 02-data/, 03-schema-post.sql, snapshot.json with row counts and checksums); an earlier export is never changed.",
    connection,
    run: (input, manifest) => withSource(deps, input, (source) => exportResult(deps, manifest, source)),
  });
}

function snapshotTool(deps: AgentDeps, context: OutsideAccessContext, spec: SnapshotToolSpec) {
  const access = deps.sql!;

  return defineOutsideTool(deps.outside, context, {
    name: spec.name,
    annotations: spec.annotations,
    description: spec.description,
    input: { connection: spec.connection, database: databaseInput, manifest: manifestInput },
    resource: (input) => resourceOf(access, input.connection, input.database),
    request: (input) => `${spec.name} ${input.manifest}`,
    handler: async (input) => {
      const loaded = await loadManifest(deps, input);

      return loaded.ok ? spec.run(input, loaded.manifest) : { text: loaded.message, isError: true, refusal: loaded.message };
    },
  });
}

async function loadManifest(deps: AgentDeps, input: SnapshotToolInput): Promise<{ ok: true; manifest: SnapshotManifest } | { ok: false; message: string }> {
  const text = await deps.docsVault!.readNote(input.manifest);

  if (text === null) {
    return { ok: false, message: `There is no manifest at ${input.manifest} in the vault.` };
  }

  const parsed = parseManifest(text);

  return parsed.ok ? { ok: true, manifest: { ...parsed.manifest, source: { connection: input.connection, database: input.database ?? parsed.manifest.source.database } } } : parsed;
}

async function withSource(deps: AgentDeps, input: SnapshotToolInput, work: (source: SnapshotSource) => Promise<OutsideToolResult>): Promise<OutsideToolResult> {
  let source: SnapshotSource | null = null;

  try {
    source = await SnapshotSource.open(connectionString(deps.sql!, input.connection), input.database);

    return await work(source);
  } catch (error) {
    return failureOf(error);
  } finally {
    await source?.close();
  }
}

async function planResult(deps: AgentDeps, manifest: SnapshotManifest, source: SnapshotSource): Promise<OutsideToolResult> {
  const report = planReport(await planSnapshot(manifest, source.run));
  const latest = readLatestExport(await deps.docsVault!.readNote(latestExportPath(manifest.name)));
  const drift = latest ? driftSection(latest, await schemaFingerprint(source.run)) : "";

  return { text: [report, drift].filter((section) => section.length > 0).join("\n\n") };
}

async function exportResult(deps: AgentDeps, manifest: SnapshotManifest, source: SnapshotSource): Promise<OutsideToolResult> {
  const plan = await planSnapshot(manifest, source.run);

  if (plan.problems.some((problem) => problem.level === "error")) {
    return { text: `${planReport(plan)}\n\nNothing was exported.`, isError: true, refusal: "The plan has errors." };
  }

  const data = await exportSnapshot(manifest, plan, source.run);
  const scripts = await generateSchemaScripts(source.run);
  const fingerprint = await schemaFingerprint(source.run);
  const createdAt = new Date();
  const folder = snapshotFolder(manifest.name, createdAt);

  for (const file of snapshotFiles(manifest, scripts, data, createdAt, fingerprint)) {
    await deps.docsVault!.createNote(`${folder}/${file.path}`, file.content);
  }

  await deps.docsVault!.writeNote(latestExportPath(manifest.name), latestExportText({ folder, createdAt: createdAt.toISOString(), schemaFingerprint: fingerprint }));

  return { text: exportSummary(folder, data.tables.length, data.tables.reduce((sum, table) => sum + table.rows, 0), [...scripts.warnings, ...data.warnings]) };
}

function exportSummary(folder: string, tables: number, rows: number, warnings: string[]): string {
  const lines = [`Exported ${rows} rows of ${tables} tables to ${folder} in the vault.`];

  if (warnings.length > 0) {
    lines.push("", "Warnings:", ...warnings.slice(0, 20).map((warning) => `- ${warning}`), ...(warnings.length > 20 ? [`- and ${warnings.length - 20} more (see snapshot.json)`] : []));
  }

  return lines.join("\n");
}

function failureOf(error: unknown): OutsideToolResult {
  const message = (error as Error).message;

  return { text: message, isError: true, denied: (error as { code?: string }).code === "ELOGIN" };
}
