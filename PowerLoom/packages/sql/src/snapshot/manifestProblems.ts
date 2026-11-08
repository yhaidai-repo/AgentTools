import { readOnlyProblem } from "../readOnlyStatement";
import { personalColumns, secretColumns } from "./sensitiveColumns";
import { matchesAny } from "./tablePatterns";
import type { Catalog } from "./models/Catalog";
import type { CatalogColumn } from "./models/CatalogColumn";
import type { PlanProblem } from "./models/PlanProblem";
import type { ScrubRule } from "./models/ScrubRule";
import type { SnapshotManifest } from "./models/SnapshotManifest";
import type { TableRule } from "./models/TableRule";

// Everything wrong or doubtful about a manifest, judged against the database's catalog and before any row is read.
export function manifestProblems(manifest: SnapshotManifest, catalog: Catalog, rules: Map<string, TableRule>): PlanProblem[] {
  const tableNames = catalog.tables.map((table) => table.name);
  const columnNames = catalog.tables.flatMap((table) => table.columns.map((column) => `${table.name}.${column.name}`));

  return [
    ...includeProblems(manifest, tableNames),
    ...unmatchedProblems("warning", "exclude", manifest.exclude ?? [], tableNames),
    ...unmatchedProblems("warning", "nullify", manifest.nullify ?? [], columnNames),
    ...scrubProblems(manifest.scrub ?? [], catalog),
    ...secretProblems(manifest.scrub ?? [], catalog, rules),
    ...personalProblems(manifest.scrub ?? [], catalog, rules),
  ];
}

function includeProblems(manifest: SnapshotManifest, tableNames: string[]): PlanProblem[] {
  const unmatched = manifest.include.flatMap((entry) => unmatchedProblems("error", "include", entry.tables, tableNames));
  const predicates = manifest.include.flatMap((entry) => predicateProblems(entry.tables, entry.where));

  return [...unmatched, ...predicates];
}

function unmatchedProblems(level: PlanProblem["level"], kind: string, patterns: string[], names: string[]): PlanProblem[] {
  return patterns
    .filter((pattern) => !names.some((name) => matchesAny([pattern], name)))
    .map((pattern) => ({ level, message: `The ${kind} pattern "${pattern}" matches nothing in the database.` }));
}

function predicateProblems(tables: string[], where?: string): PlanProblem[] {
  const problem = where === undefined ? null : readOnlyProblem(`SELECT 1 FROM t WHERE ${where}`);

  return problem ? [{ level: "error", message: `The where of ${tables.join(", ")} is refused: ${problem}` }] : [];
}

function scrubProblems(scrub: ScrubRule[], catalog: Catalog): PlanProblem[] {
  const columns = new Map(catalog.tables.flatMap((table) => table.columns.map((column): [string, CatalogColumn] => [`${table.name}.${column.name}`.toLowerCase(), column])));
  const duplicates = scrub.filter((rule, index) => scrub.findIndex((other) => sameColumn(other, rule)) !== index);

  return [
    ...duplicates.map((rule) => error(`The scrub rule for ${rule.column} is given twice.`)),
    ...scrub.flatMap((rule) => ruleProblems(rule, columns.get(rule.column.toLowerCase()))),
  ];
}

function ruleProblems(rule: ScrubRule, column?: CatalogColumn): PlanProblem[] {
  if (!column) {
    return [error(`The scrub rule names ${rule.column}, which is not a column of the database.`)];
  }

  if (rule.mode === "constant" && rule.value === undefined) {
    return [error(`The constant scrub rule for ${rule.column} has no value.`)];
  }

  if (rule.mode === "keep" && !rule.reason?.trim()) {
    return [error(`The keep rule for ${rule.column} must say why the real values are safe to copy.`)];
  }

  if (rule.mode === "null" && !column.nullable) {
    return [error(`${rule.column} cannot be empty (it is NOT NULL): scrub it with a constant.`)];
  }

  return [];
}

// Judged after the rows are counted: a table that keeps no rows copies no value, so its NOT NULL columns can stay in nullify.
export function nullifyProblems(manifest: SnapshotManifest, catalog: Catalog, tablesWithRows: Set<string>): PlanProblem[] {
  const scrub = manifest.scrub ?? [];

  return catalog.tables
    .filter((table) => tablesWithRows.has(table.name))
    .flatMap((table) => table.columns.filter((column) => !column.nullable && matchesAny(manifest.nullify ?? [], `${table.name}.${column.name}`) && !hasConstant(scrub, table.name, column.name)).map((column) => error(`${table.name}.${column.name} is in nullify but cannot be empty (it is NOT NULL): give it a constant in scrub.`)));
}

function hasConstant(scrub: ScrubRule[], table: string, column: string): boolean {
  return scrub.some((rule) => rule.mode === "constant" && rule.column.toLowerCase() === `${table}.${column}`.toLowerCase());
}

function secretProblems(scrub: ScrubRule[], catalog: Catalog, rules: Map<string, TableRule>): PlanProblem[] {
  return catalog.tables
    .filter((table) => rules.get(table.name)?.mode !== "none")
    .flatMap((table) => secretColumns(table.columns).filter((column) => !isScrubbed(scrub, table.name, column.name)).map((column) => error(`${table.name}.${column.name} looks like a secret and has no scrub rule: empty it, replace it, or keep it with a reason.`)));
}

function personalProblems(scrub: ScrubRule[], catalog: Catalog, rules: Map<string, TableRule>): PlanProblem[] {
  const tables = catalog.tables.filter((table) => rules.get(table.name)?.mode !== "none");
  const found = tables.map((table) => ({ table, names: personalColumns(table.columns).filter((column) => !isScrubbed(scrub, table.name, column.name)).map((column) => column.name) }));

  return found.filter((entry) => entry.names.length > 0).map((entry) => ({ level: "warning", message: `${entry.table.name} copies personal details as they are: ${entry.names.join(", ")}.` }));
}

function isScrubbed(scrub: ScrubRule[], table: string, column: string): boolean {
  return scrub.some((rule) => rule.column.toLowerCase() === `${table}.${column}`.toLowerCase());
}

function sameColumn(left: ScrubRule, right: ScrubRule): boolean {
  return left.column.toLowerCase() === right.column.toLowerCase();
}

function error(message: string): PlanProblem {
  return { level: "error", message };
}
