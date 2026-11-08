import type { Readable } from "node:stream";
import type { LoadResult } from "./models/LoadResult";
import type { RowCount } from "./models/RowCount";
import type { SnapshotInfo } from "./models/SnapshotInfo";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { StagedSnapshot } from "./models/StagedSnapshot";
import type { TableLoad } from "./models/TableLoad";
import { refuse, succeed } from "./outcomes";
import { INFO_FILE, POST_DATA_FILE, PRE_DATA_FILE, dataFilesOf, missingFilesOf, parseInfo } from "./snapshotFiles";
import type { SnapshotStage } from "./SnapshotStage";
import type { SqlBackups } from "./SqlBackups";
import { templateIdOf } from "./SqlBackups";
import type { SqlSession } from "./SqlSession";
import { validateDatabase } from "./sqlIdentifiers";
import { errorsOf, failureOf } from "./sqlOutput";
import { USER_TABLE_COUNT_SQL, createDatabaseSql, dropDatabaseSql } from "./sqlStatements";
import { exactCountsOf } from "./tableCounts";

// Loads a snapshot folder into one database of an instance: the schema script, every data script in file-name order,
// the post-data script, then a check of every table's rows against snapshot.json. Only a load without errors or
// mismatches becomes the instance's template.
export class SnapshotLoader {
  constructor(
    private readonly session: SqlSession,
    private readonly stage: SnapshotStage,
    private readonly backups: SqlBackups,
  ) {}

  async load(database: string, tar: Readable): Promise<SqlLocalOutcome<LoadResult>> {
    const valid = validateDatabase(database);

    if (!valid.ok) {
      return valid;
    }

    const staged = await this.stage.stage(tar);

    if (!staged.ok) {
      return staged;
    }

    try {
      return await this.loadStaged(database, staged.value);
    } finally {
      await this.stage.remove(staged.value);
    }
  }

  private async loadStaged(database: string, staged: StagedSnapshot): Promise<SqlLocalOutcome<LoadResult>> {
    const complete = missingFilesOf(staged);

    if (!complete.ok) {
      return complete;
    }

    const info = parseInfo(await this.stage.read(staged, INFO_FILE));

    if (!info.ok) {
      return info;
    }

    const prepared = await this.prepareDatabase(database);

    if (!prepared.ok) {
      return prepared;
    }

    const errors = await this.runInOrder(database, staged, [PRE_DATA_FILE, ...dataFilesOf(staged)], 0);

    return errors.length > 0 ? succeed(await this.dropFailed(database, errors)) : this.verify(database, staged, info.value);
  }

  // The database was empty or new before this load, so dropping it loses nothing and lets a corrected load run again.
  private async dropFailed(database: string, errors: string[]): Promise<LoadResult> {
    const dropped = await this.session.query(dropDatabaseSql(database));
    const note = dropped.ok ? `The database ${database} was dropped, so a corrected load can run again` : `The database ${database} could not be dropped (${dropped.reason}) and holds what loaded`;

    return failedLoad(database, [...errors, note]);
  }

  // A database that already holds tables isn't loaded over: a restore or reset replaces it with a backup taken first.
  private async prepareDatabase(database: string): Promise<SqlLocalOutcome<null>> {
    const exists = await this.session.databaseExists(database);

    if (!exists.ok) {
      return exists;
    }

    return exists.value ? this.requireEmpty(database) : this.createDatabase(database);
  }

  private async requireEmpty(database: string): Promise<SqlLocalOutcome<null>> {
    const tables = await this.session.query(USER_TABLE_COUNT_SQL, database);

    if (!tables.ok) {
      return tables;
    }

    return tables.value[0]?.[0] === "0" ? succeed(null) : refuse(409, `The database ${database} has tables already: restore or reset it, or load into a new database name`);
  }

  private async createDatabase(database: string): Promise<SqlLocalOutcome<null>> {
    const created = await this.session.query(createDatabaseSql(database));

    return created.ok ? succeed(null) : refuse(422, `Creating the database ${database} failed: ${created.reason}`);
  }

  // Stops at the first script that fails; its errors, each with the file's name, are the load's errors.
  private async runInOrder(database: string, staged: StagedSnapshot, files: string[], index: number): Promise<string[]> {
    if (index >= files.length) {
      return [];
    }

    const run = await this.session.runFile(`${staged.folder}/${files[index]}`, database, true);

    return run.ok ? this.runInOrder(database, staged, files, index + 1) : failureOf(run.output).map((error) => `${files[index]}: ${error}`);
  }

  private async verify(database: string, staged: StagedSnapshot, info: SnapshotInfo): Promise<SqlLocalOutcome<LoadResult>> {
    const warnings = await this.runPostData(database, staged);
    const counts = await exactCountsOf(this.session, database, info.tables.map((entry) => entry.table));

    if (!counts.ok) {
      return succeed({ ...failedLoad(database, [`Counting the loaded rows failed: ${counts.reason}`]), warnings });
    }

    const tables = compare(info.tables, counts.value);
    const mismatches = tables.filter((table) => table.expected !== table.loaded);
    const template = mismatches.length === 0 ? await this.takeTemplate(database) : null;

    return succeed({ database, tables, mismatches, errors: template?.errors ?? [], warnings, templateBackupId: template?.id ?? null });
  }

  // Indexes, foreign keys and code: every batch runs, and what fails is a warning, never a reason to drop the data.
  private async runPostData(database: string, staged: StagedSnapshot): Promise<string[]> {
    if (!staged.files.includes(POST_DATA_FILE)) {
      return [];
    }

    const run = await this.session.runFile(`${staged.folder}/${POST_DATA_FILE}`, database, false);

    return run.ok ? errorsOf(run.output) : failureOf(run.output);
  }

  private async takeTemplate(database: string): Promise<{ id: string | null; errors: string[] }> {
    const template = await this.backups.create({ database, label: "template" }, "template", templateIdOf(database));

    return template.ok ? { id: template.value.id, errors: [] } : { id: null, errors: [`The template backup failed: ${template.reason}`] };
  }
}

function compare(expected: RowCount[], loaded: RowCount[]): TableLoad[] {
  const rows = new Map(loaded.map((count) => [count.table, count.rows]));

  return expected.map((entry) => ({ table: entry.table, expected: entry.rows, loaded: rows.get(entry.table) ?? 0 }));
}

function failedLoad(database: string, errors: string[]): LoadResult {
  return { database, tables: [], mismatches: [], errors, warnings: [], templateBackupId: null };
}
