import { FINGERPRINT_SQL } from "./fingerprintSql";
import type { SchemaFingerprint } from "./models/SchemaFingerprint";
import type { SqlRunner } from "../models/SqlRunner";

// The source's schema as one hash per object, read in one query.
export async function schemaFingerprint(run: SqlRunner): Promise<SchemaFingerprint> {
  const rows = await run(FINGERPRINT_SQL);

  return Object.fromEntries(rows.map((row) => [String(row[0]), String(row[1])]));
}

// What changed in the schema between two fingerprints, as short lines: added, removed and changed objects.
export function schemaDrift(before: SchemaFingerprint, after: SchemaFingerprint): string[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();

  return names.flatMap((name) => driftOf(name, before[name], after[name]));
}

function driftOf(name: string, was: string | undefined, now: string | undefined): string[] {
  if (was === now) {
    return [];
  }

  if (was === undefined) {
    return [`added: ${name}`];
  }

  return now === undefined ? [`removed: ${name}`] : [`changed: ${name}`];
}
