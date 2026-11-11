import type { SqlBackup, SqlInstanceSummary, SqlLoadResult, SqlRestoreResult, SqlTableLoad } from "@powerloom/sandbox";
import { toMarkdownTable } from "@powerloom/sql";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { hostAddressOf } from "./instanceHost";

const MAX_LINES = 20;
const MAX_LINE_CHARS = 300;

export function instancesText(vault: string, instances: SqlInstanceSummary[]): OutsideToolResult {
  if (instances.length === 0) {
    return { text: `No local SQL Server of ${vault} yet: sql_local_provision starts one.`, rows: 0 };
  }

  const rows = instances.map((instance) => [instance.name, instance.state, instance.host, hostAddressOf(instance.hostPort) ?? "none", instance.createdAt]);

  return { text: toMarkdownTable(["name", "state", "host", "on this PC", "created"], rows), rows: rows.length };
}

export function backupsText(name: string, backups: SqlBackup[]): string {
  if (backups.length === 0) {
    return `${name} has no backups.`;
  }

  const rows = backups.map((backup) => [backup.id, backup.kind, backup.database, backup.label, backup.createdAt, backup.sizeBytes]);

  return `Backups of ${name}:\n${toMarkdownTable(["id", "kind", "database", "label", "created", "bytes"], rows)}`;
}

export function loadText(folder: string, name: string, result: SqlLoadResult): OutsideToolResult {
  const loaded = result.tables.reduce((sum, table) => sum + table.loaded, 0);
  const sections = [loadHeadline(folder, name, result, loaded), listSection("Errors", result.errors), listSection("Row counts that differ from the snapshot", differences(result)), listSection("Warnings", result.warnings)];

  return { text: sections.filter((section) => section).join("\n\n"), isError: result.errors.length > 0, rows: loaded };
}

function loadHeadline(folder: string, database: string, result: SqlLoadResult, loaded: number): string {
  if (result.errors.length > 0) {
    return `Loading ${folder} into ${result.database || database} stopped on errors (${loaded} rows were loaded before it stopped); no template backup was taken, so reset has nothing to restore.`;
  }

  const template = result.templateBackupId ? ` Template backup: ${result.templateBackupId} (sql_local_reset restores it).` : "";

  return `Loaded ${folder} into ${result.database}: ${result.tables.length} tables, ${loaded} rows.${template}`;
}

function differences(result: SqlLoadResult): unknown[] {
  const tables = result.tables.filter((table) => table.expected !== table.loaded).map((table) => differenceOf(table));

  return tables.length > 0 ? tables : result.mismatches;
}

function differenceOf(table: SqlTableLoad): string {
  return `${table.table}: the snapshot has ${table.expected} rows, ${table.loaded} were loaded`;
}

function listSection(title: string, items: unknown[]): string {
  if (items.length === 0) {
    return "";
  }

  const shown = items.slice(0, MAX_LINES).map((item) => `- ${lineOf(item)}`);
  const rest = items.length > MAX_LINES ? [`- and ${items.length - MAX_LINES} more`] : [];

  return [`${title} (${items.length}):`, ...shown, ...rest].join("\n");
}

function lineOf(item: unknown): string {
  const text = typeof item === "string" ? item : JSON.stringify(item);

  return text.length > MAX_LINE_CHARS ? `${text.slice(0, MAX_LINE_CHARS)}…` : text;
}

export function restoreText(what: string, result: SqlRestoreResult): OutsideToolResult {
  if (result.autoBackupId === null) {
    return { text: `${what} restored under the new name ${result.restoredAs}; nothing was replaced.` };
  }

  const lost = result.discarded.map((table) => `${table.table}: ${table.rowsBefore} rows before, ${table.rowsAfter} after`);
  const headline = `${what} restored over ${result.restoredAs}. What it replaced is in the automatic backup ${result.autoBackupId}.`;

  return { text: [headline, listSection("Tables the restore changed", lost)].filter((section) => section).join("\n\n") };
}
