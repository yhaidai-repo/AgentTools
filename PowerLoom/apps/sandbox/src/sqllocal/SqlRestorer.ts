import type { BackupFiles } from "./BackupFiles";
import type { RestoreRequest } from "./models/RestoreRequest";
import type { RestoreResult } from "./models/RestoreResult";
import type { RowCount } from "./models/RowCount";
import type { SqlBackup } from "./models/SqlBackup";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import type { SqlBackups } from "./SqlBackups";
import type { SqlSession } from "./SqlSession";
import { validateDatabase } from "./sqlIdentifiers";
import { fileListSql, moveSql, multiUserSql, restoreSql } from "./sqlStatements";
import { discardedBetween, rowCountsOf } from "./tableCounts";

const EXTENSIONS: Record<string, string> = { D: "mdf", L: "ldf" };

// Restores one instance's backups. A restore that replaces a database takes an automatic backup of it first and says
// which tables changed; one under a new name replaces nothing.
export class SqlRestorer {
  constructor(
    private readonly session: SqlSession,
    private readonly backups: SqlBackups,
    private readonly files: BackupFiles,
  ) {}

  async restore(request: RestoreRequest): Promise<SqlLocalOutcome<RestoreResult>> {
    const backup = await this.backups.resolve(request.backup, request.database);

    if (!backup.ok) {
      return backup;
    }

    return request.asDatabase === undefined ? this.replace(request.database, backup.value) : this.restoreAs(request.asDatabase, backup.value);
  }

  /** The template of the database restored over it. */
  reset(database: string): Promise<SqlLocalOutcome<RestoreResult>> {
    return this.restore({ backup: "template", database });
  }

  private async replace(database: string, backup: SqlBackup): Promise<SqlLocalOutcome<RestoreResult>> {
    const exists = await this.session.databaseExists(database);

    if (!exists.ok) {
      return exists;
    }

    return exists.value ? this.replaceExisting(database, backup) : this.restoreInto(database, backup, false, null);
  }

  private async replaceExisting(database: string, backup: SqlBackup): Promise<SqlLocalOutcome<RestoreResult>> {
    const before = await rowCountsOf(this.session, database);

    if (!before.ok) {
      return before;
    }

    const auto = await this.backups.create({ database, label: `before restoring ${backup.id}` }, "auto");

    if (!auto.ok) {
      return auto;
    }

    const restored = await this.restoreInto(database, backup, true, auto.value.id);

    return restored.ok ? this.withDiscarded(restored.value, before.value) : restored;
  }

  private async withDiscarded(restored: RestoreResult, before: RowCount[]): Promise<SqlLocalOutcome<RestoreResult>> {
    const after = await rowCountsOf(this.session, restored.restoredAs);

    return after.ok ? succeed({ ...restored, discarded: discardedBetween(before, after.value) }) : after;
  }

  private async restoreAs(asDatabase: string, backup: SqlBackup): Promise<SqlLocalOutcome<RestoreResult>> {
    const valid = validateDatabase(asDatabase, "asDatabase");

    if (!valid.ok) {
      return valid;
    }

    const exists = await this.session.databaseExists(asDatabase);

    if (!exists.ok) {
      return exists;
    }

    return exists.value ? refuse(409, `The database ${asDatabase} exists already: restoring under that name would replace it, so pick a new name`) : this.restoreInto(asDatabase, backup, false, null);
  }

  private async restoreInto(database: string, backup: SqlBackup, replacing: boolean, autoBackupId: string | null): Promise<SqlLocalOutcome<RestoreResult>> {
    const moves = await this.movesFor(database, backup);

    if (!moves.ok) {
      return moves;
    }

    const restored = await this.session.query(restoreSql(database, this.files.pathOf(backup.id), moves.value, replacing));

    if (!restored.ok) {
      await this.reopen(database, replacing);

      return refuse(422, `Restoring ${backup.id} into ${database} failed: ${restored.reason}`);
    }

    return succeed({ restoredAs: database, autoBackupId, discarded: [] });
  }

  // A failed restore over a database that was taken out of use leaves it that way.
  private async reopen(database: string, replacing: boolean): Promise<void> {
    if (replacing) {
      await this.session.query(multiUserSql(database));
    }
  }

  // The backed-up database's own file names are free only in the database it came from: any other target moves its files.
  private async movesFor(database: string, backup: SqlBackup): Promise<SqlLocalOutcome<string[]>> {
    if (database === backup.database) {
      return succeed([]);
    }

    const listed = await this.session.query(fileListSql(this.files.pathOf(backup.id)));

    return listed.ok ? movesOf(database, listed.value) : refuse(422, `Reading the files of ${backup.id} failed: ${listed.reason}`);
  }
}

// FILELISTONLY rows: LogicalName, PhysicalName, Type (D data, L log; S and F, filestream and full-text, aren't carried over).
function movesOf(database: string, files: string[][]): SqlLocalOutcome<string[]> {
  const unsupported = files.find(([, , type]) => EXTENSIONS[type] === undefined);

  if (unsupported) {
    return refuse(422, `The backup has a file of type ${unsupported[2]} (${unsupported[0]}), which can't be restored under another name`);
  }

  return succeed(files.map(([logical, , type], index) => moveSql(logical, database, index, extensionOf(type, index))));
}

// The first data file is the primary (.mdf); further ones are secondary (.ndf).
function extensionOf(type: string, index: number): string {
  return type === "D" && index > 0 ? "ndf" : EXTENSIONS[type];
}
