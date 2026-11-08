import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";

const DATABASE_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/;
const SYSTEM_DATABASES = ["master", "model", "msdb", "tempdb"];
const BACKUP_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/;
const MAX_ECHOED_CHARS = 40;

/** A database name that is safe in a statement and in a file name; the system databases are never a target. */
export function validateDatabase(database: string, field = "database"): SqlLocalOutcome<string> {
  if (!DATABASE_PATTERN.test(database)) {
    return refuse(400, `The ${field} "${database.slice(0, MAX_ECHOED_CHARS)}" is not valid: letters, digits, underscores and dashes, 1 to 64 characters, not starting with a dash`);
  }

  if (SYSTEM_DATABASES.includes(database.toLowerCase())) {
    return refuse(400, `The ${field} "${database}" is a system database: pick another name`);
  }

  return succeed(database);
}

export function validateBackupId(id: string): SqlLocalOutcome<string> {
  return BACKUP_ID_PATTERN.test(id) ? succeed(id) : refuse(400, `"${id.slice(0, MAX_ECHOED_CHARS)}" is not a backup id`);
}

export function bracketed(identifier: string): string {
  return `[${identifier.replaceAll("]", "]]")}]`;
}

export function stringLiteral(value: string): string {
  return `N'${value.replaceAll("'", "''")}'`;
}

/** "m.User" as [m].[User]; a name without a schema is in dbo. */
export function tableReference(qualified: string): string {
  const dot = qualified.indexOf(".");

  return dot < 0 ? `${bracketed("dbo")}.${bracketed(qualified)}` : `${bracketed(qualified.slice(0, dot))}.${bracketed(qualified.slice(dot + 1))}`;
}
