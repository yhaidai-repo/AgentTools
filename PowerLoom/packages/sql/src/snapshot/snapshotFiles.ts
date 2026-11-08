import { createHash } from "node:crypto";
import type { SnapshotData } from "./export/models/SnapshotData";
import type { SchemaFingerprint } from "./schema/models/SchemaFingerprint";
import type { SchemaScripts } from "./schema/models/SchemaScripts";
import type { SnapshotFile } from "./models/SnapshotFile";
import type { SnapshotManifest } from "./models/SnapshotManifest";

export const PRE_DATA_FILE = "01-schema-pre.sql";
export const POST_DATA_FILE = "03-schema-post.sql";
export const INFO_FILE = "snapshot.json";

// The folder a snapshot is written to, in the order a loader runs it: the tables, every table's rows (`02-data/`, any
// order), then indexes, foreign keys and code. `snapshot.json` says what the folder should contain: the row counts to
// check after loading and a checksum per file.
export function snapshotFiles(manifest: SnapshotManifest, scripts: SchemaScripts, data: SnapshotData, createdAt: Date, fingerprint?: SchemaFingerprint): SnapshotFile[] {
  const dataFiles = data.tables.map((table, index): SnapshotFile => ({ path: `02-data/${String(index + 1).padStart(3, "0")}-${table.table}.sql`, content: table.script }));
  const files: SnapshotFile[] = [{ path: PRE_DATA_FILE, content: scripts.preData }, ...dataFiles, { path: POST_DATA_FILE, content: scripts.postData }];
  const info = {
    name: manifest.name,
    createdAt: createdAt.toISOString(),
    source: manifest.source,
    tables: data.tables.map((table, index) => ({ table: table.table, rows: table.rows, file: dataFiles[index].path })),
    files: files.map((file) => ({ path: file.path, sha256: sha256(file.content) })),
    warnings: [...scripts.warnings, ...data.warnings],
    ...(fingerprint ? { schemaFingerprint: fingerprint } : {}),
    manifest,
  };

  return [...files, { path: INFO_FILE, content: `${JSON.stringify(info, null, 2)}\n` }];
}

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}
