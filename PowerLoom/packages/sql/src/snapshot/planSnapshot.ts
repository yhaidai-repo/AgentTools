import { buildKeepGraph, keepOrder } from "./keepGraph";
import { keepCountSql } from "./keepCountSql";
import { loadCatalog } from "./loadCatalog";
import { manifestProblems, nullifyProblems } from "./manifestProblems";
import { matchesAny } from "./tablePatterns";
import { tableRulesOf } from "./tableRules";
import type { KeepNode } from "./models/KeepNode";
import type { PlanProblem } from "./models/PlanProblem";
import type { SnapshotManifest } from "./models/SnapshotManifest";
import type { SnapshotPlan } from "./models/SnapshotPlan";
import type { SqlRunner } from "./models/SqlRunner";
import type { TablePlan } from "./models/TablePlan";

type Counted = { rows: number } | { problem: PlanProblem };

// The dry run: reads the catalog and counts, per table with rows in the snapshot, the rows it would keep. Nothing is
// written anywhere; an export may start only when the plan has no error.
export async function planSnapshot(manifest: SnapshotManifest, run: SqlRunner): Promise<SnapshotPlan> {
  const catalog = await loadCatalog(run);
  const rules = tableRulesOf(manifest, catalog.tables.map((table) => table.name));
  const graph = buildKeepGraph(catalog, rules, (column) => matchesAny(manifest.nullify ?? [], column));
  const tables: TablePlan[] = [];
  const problems = manifestProblems(manifest, catalog, rules);

  for (const table of catalog.tables) {
    const rule = rules.get(table.name)!;
    const counted = rule.mode === "none" ? undefined : await countKept(graph, table.name, run);

    tables.push({ table: table.name, rule, sourceRows: table.rows, keptRows: keptRowsOf(counted), scrubbed: scrubbedColumns(manifest, table.name) });
    problems.push(...problemsOf(counted, table.name, rule.mode, table.rows));
  }

  problems.push(...nullifyProblems(manifest, catalog, new Set(tables.filter((entry) => (entry.keptRows ?? 0) > 0).map((entry) => entry.table))));

  return { name: manifest.name, tables, problems };
}

function keptRowsOf(counted: Counted | undefined): number | undefined {
  return counted && "rows" in counted ? counted.rows : undefined;
}

function scrubbedColumns(manifest: SnapshotManifest, table: string): string[] {
  const prefix = `${table.toLowerCase()}.`;

  return (manifest.scrub ?? []).filter((rule) => rule.column.toLowerCase().startsWith(prefix)).map((rule) => rule.column.slice(prefix.length));
}

async function countKept(graph: Map<string, KeepNode>, table: string, run: SqlRunner): Promise<Counted> {
  const { order, cycle } = keepOrder(graph, table);

  if (cycle) {
    return { problem: { level: "error", message: `${table}: the foreign keys lead back to ${cycle}; add one of the cycle's columns to nullify.` } };
  }

  try {
    const rows = await run(keepCountSql(graph, order, table));

    return { rows: Number(rows[0]?.[0]) };
  } catch (failure) {
    return { problem: { level: "error", message: `${table}: counting its rows failed: ${(failure as Error).message}` } };
  }
}

function problemsOf(counted: Counted | undefined, table: string, mode: string, sourceRows: number): PlanProblem[] {
  if (!counted) {
    return [];
  }

  if ("problem" in counted) {
    return [counted.problem];
  }

  return counted.rows === 0 && sourceRows > 0 ? [{ level: "warning", message: `${table} (${mode}) keeps no rows although it has about ${sourceRows}.` }] : [];
}
