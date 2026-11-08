import type { SnapshotInfo } from "./models/SnapshotInfo";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { StagedSnapshot } from "./models/StagedSnapshot";
import { refuse, succeed } from "./outcomes";

export const PRE_DATA_FILE = "01-schema-pre.sql";
export const POST_DATA_FILE = "03-schema-post.sql";
export const INFO_FILE = "snapshot.json";
const DATA_PREFIX = "02-data/";

/** The data scripts in file-name order (their names carry the load order). */
export function dataFilesOf(staged: StagedSnapshot): string[] {
  return staged.files.filter((file) => file.startsWith(DATA_PREFIX) && file.endsWith(".sql")).sort(byName);
}

/** The folder must hold the schema script and snapshot.json; the data and post-data scripts may be absent. */
export function missingFilesOf(staged: StagedSnapshot): SqlLocalOutcome<null> {
  const missing = [PRE_DATA_FILE, INFO_FILE].filter((file) => !staged.files.includes(file));

  return missing.length === 0 ? succeed(null) : refuse(400, `The snapshot folder has no ${missing.join(" or ")}`);
}

export function parseInfo(text: string): SqlLocalOutcome<SnapshotInfo> {
  const tables = tablesOf(text);

  return tables ? succeed({ tables }) : refuse(400, `${INFO_FILE} is not a snapshot description: it needs a "tables" list of { table, rows }`);
}

function tablesOf(text: string): SnapshotInfo["tables"] | null {
  try {
    const parsed = JSON.parse(text) as { tables?: { table?: unknown; rows?: unknown }[] };
    const valid = Array.isArray(parsed.tables) && parsed.tables.every((entry) => typeof entry.table === "string" && Number.isInteger(entry.rows));

    return valid ? (parsed.tables ?? []).map((entry) => ({ table: String(entry.table), rows: Number(entry.rows) })) : null;
  } catch {
    return null;
  }
}

// Code-unit order, not the locale's: the files are numbered, and every machine must run them the same way.
function byName(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}
