import { buildKeepGraph, keepOrder } from "../keepGraph";
import { loadCatalog } from "../loadCatalog";
import { matchesAny } from "../tablePatterns";
import { tableRulesOf } from "../tableRules";
import { exportColumnSql } from "./exportColumnSql";
import { exportRowsSql } from "./exportRowsSql";
import { insertScript } from "./insertScript";
import { isCopyable, isUnsupportedType } from "./literalSql";
import type { CatalogTable } from "../models/CatalogTable";
import type { KeepNode } from "../models/KeepNode";
import type { SnapshotManifest } from "../models/SnapshotManifest";
import type { SnapshotPlan } from "../models/SnapshotPlan";
import type { SqlRunner } from "../models/SqlRunner";
import type { ExportedTable } from "./models/ExportedTable";
import type { SnapshotData } from "./models/SnapshotData";

// Reads the rows a plan keeps and turns them into INSERT scripts, scrubbed as the manifest says. A plan with an error
// is refused: the dry run exists to catch an uncovered secret before any row is read.
export async function exportSnapshot(manifest: SnapshotManifest, plan: SnapshotPlan, run: SqlRunner): Promise<SnapshotData> {
  if (plan.problems.some((problem) => problem.level === "error")) {
    throw new Error("The plan has errors: fix them and plan again before exporting.");
  }

  const catalog = await loadCatalog(run);
  const rules = tableRulesOf(manifest, catalog.tables.map((table) => table.name));
  const graph = buildKeepGraph(catalog, rules, (column) => matchesAny(manifest.nullify ?? [], column));
  const wanted = new Set(plan.tables.filter((entry) => (entry.keptRows ?? 0) > 0).map((entry) => entry.table));
  const tables: ExportedTable[] = [];

  for (const table of catalog.tables.filter((entry) => wanted.has(entry.name))) {
    tables.push(await exportTable(manifest, graph, table, run));
  }

  return { tables, warnings: unsupportedWarnings(catalog.tables.filter((entry) => wanted.has(entry.name))) };
}

async function exportTable(manifest: SnapshotManifest, graph: Map<string, KeepNode>, table: CatalogTable, run: SqlRunner): Promise<ExportedTable> {
  const columns = table.columns.filter((column) => isCopyable(column));
  const { order } = keepOrder(graph, table.name);
  const rows = await run(exportRowsSql(graph, order, table.name, columns.map((column) => exportColumnSql(manifest, table.name, column))));

  return { table: table.name, rows: rows.length, script: insertScript(table.name, columns, rows.map((row) => String(row[0]))) };
}

function unsupportedWarnings(tables: CatalogTable[]): string[] {
  return tables.flatMap((table) => table.columns.filter((column) => isUnsupportedType(column)).map((column) => `${table.name}.${column.name} (${column.type}) is copied as NULL.`));
}
