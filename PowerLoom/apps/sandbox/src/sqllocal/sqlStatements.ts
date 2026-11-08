import { bracketed, stringLiteral, tableReference } from "./sqlIdentifiers";
import { DATA_FILES_FOLDER } from "./sqlLocalNames";

export function databaseExistsSql(database: string): string {
  return `SELECT COUNT(*) FROM sys.databases WHERE name = ${stringLiteral(database)}`;
}

export function createDatabaseSql(database: string): string {
  return `CREATE DATABASE ${bracketed(database)}`;
}

/** Takes the database out of use first, so a load that failed halfway can be dropped while its session is still open. */
export function dropDatabaseSql(database: string): string {
  return `ALTER DATABASE ${bracketed(database)} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE ${bracketed(database)}`;
}

export const USER_TABLE_COUNT_SQL = "SELECT COUNT(*) FROM sys.tables";

// sys.partitions is the engine's own count: one query for every table, without reading them.
export const ROW_COUNTS_SQL = [
  "SELECT s.name + N'.' + t.name, SUM(p.rows)",
  "FROM sys.tables t",
  "JOIN sys.schemas s ON s.schema_id = t.schema_id",
  "JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)",
  "GROUP BY s.name, t.name",
  "ORDER BY 1",
].join(" ");

/** The exact row count of each table in one batch: a table that doesn't exist fails the whole batch. */
export function exactCountsSql(tables: string[]): string {
  return tables.map((table) => `SELECT ${stringLiteral(table)}, COUNT_BIG(*) FROM ${tableReference(table)}`).join(" UNION ALL ");
}

export function backupSql(database: string, path: string): string {
  return `BACKUP DATABASE ${bracketed(database)} TO DISK = ${stringLiteral(path)} WITH INIT, FORMAT, CHECKSUM`;
}

export function fileListSql(path: string): string {
  return `RESTORE FILELISTONLY FROM DISK = ${stringLiteral(path)}`;
}

/** A restore over a database that exists takes it out of use for its length; `moves` puts the files under new names. */
export function restoreSql(database: string, path: string, moves: string[], replacing: boolean): string {
  const options = [...(replacing ? ["REPLACE"] : []), "RECOVERY", ...moves].join(", ");
  const restore = `RESTORE DATABASE ${bracketed(database)} FROM DISK = ${stringLiteral(path)} WITH ${options}`;

  return replacing ? `${singleUserSql(database)}; ${restore}; ${multiUserSql(database)}` : restore;
}

export function singleUserSql(database: string): string {
  return `ALTER DATABASE ${bracketed(database)} SET SINGLE_USER WITH ROLLBACK IMMEDIATE`;
}

export function multiUserSql(database: string): string {
  return `ALTER DATABASE ${bracketed(database)} SET MULTI_USER WITH ROLLBACK IMMEDIATE`;
}

/** MOVE clause of one file of a backup: the database's own file names, not the backed-up database's. */
export function moveSql(logicalName: string, database: string, index: number, extension: string): string {
  return `MOVE ${stringLiteral(logicalName)} TO ${stringLiteral(`${DATA_FILES_FOLDER}/${database}_${index}.${extension}`)}`;
}
