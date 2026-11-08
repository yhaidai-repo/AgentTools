import { schemaDrift, type SchemaFingerprint } from "@powerloom/sql";
import type { LatestExport } from "./models/LatestExport";
import { SNAPSHOT_ROOT } from "./snapshotFolder";

const MAX_DRIFT_LINES = 30;

export function latestExportPath(name: string): string {
  return `${SNAPSHOT_ROOT}/${name}/latest.json`;
}

export function latestExportText(latest: LatestExport): string {
  return `${JSON.stringify(latest, null, 2)}\n`;
}

// The pointer an export leaves beside its folders; null when there was none or it can't be read.
export function readLatestExport(text: string | null): LatestExport | null {
  try {
    const parsed = text === null ? null : (JSON.parse(text) as Partial<LatestExport>);

    return parsed?.folder && parsed.createdAt && parsed.schemaFingerprint ? (parsed as LatestExport) : null;
  } catch {
    return null;
  }
}

// What the plan adds: how the source's schema differs from the one the last export saw.
export function driftSection(latest: LatestExport | null, current: SchemaFingerprint): string {
  if (!latest) {
    return "";
  }

  const drift = schemaDrift(latest.schemaFingerprint, current);

  if (drift.length === 0) {
    return `## Schema since the last export\nNo schema changes since ${latest.folder} (${latest.createdAt}).`;
  }

  const shown = drift.slice(0, MAX_DRIFT_LINES).map((line) => `- ${line}`);
  const rest = drift.length > MAX_DRIFT_LINES ? [`- and ${drift.length - MAX_DRIFT_LINES} more`] : [];

  return [`## Schema since the last export`, `${drift.length} object(s) changed since ${latest.folder} (${latest.createdAt}); export again to refresh the snapshot.`, ...shown, ...rest].join("\n");
}
