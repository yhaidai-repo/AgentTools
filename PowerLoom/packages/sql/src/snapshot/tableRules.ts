import { matchesAny } from "./tablePatterns";
import type { SnapshotManifest } from "./models/SnapshotManifest";
import type { TableRule } from "./models/TableRule";

const SCHEMA_ONLY: TableRule = { mode: "none" };

// The rule of every table: an exclude wins, then the last include that matches, else schema only.
export function tableRulesOf(manifest: SnapshotManifest, tableNames: string[]): Map<string, TableRule> {
  return new Map(tableNames.map((name) => [name, ruleOf(manifest, name)]));
}

function ruleOf(manifest: SnapshotManifest, name: string): TableRule {
  if (matchesAny(manifest.exclude ?? [], name)) {
    return SCHEMA_ONLY;
  }

  const include = [...manifest.include].reverse().find((entry) => matchesAny(entry.tables, name));

  if (!include) {
    return SCHEMA_ONLY;
  }

  return include.where ? { mode: "filtered", where: include.where } : { mode: "all" };
}
