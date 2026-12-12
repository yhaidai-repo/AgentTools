import { randomBytes } from "node:crypto";
import type { BackupFiles } from "./BackupFiles";
import type { BackupMeta } from "./models/BackupMeta";
import type { BackupKind } from "./models/BackupKind";
import type { BackupRequest } from "./models/BackupRequest";
import type { SqlBackup } from "./models/SqlBackup";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import type { SqlSession } from "./SqlSession";
import { validateBackupId } from "./sqlIdentifiers";
import { backupSql } from "./sqlStatements";

// Automatic backups pile up with every restore and reset: the oldest past this many are removed.
const MAX_AUTO_BACKUPS = 20;

export function templateIdOf(database: string): string {
  return `template-${database}`;
}

// Takes, lists and removes the backups of one instance. A template backup has a fixed id per database, so a new
// template overwrites the old one.
export class SqlBackups {
  constructor(
    private readonly session: SqlSession,
    private readonly files: BackupFiles,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(request: BackupRequest, kind: BackupKind, id: string = this.newId()): Promise<SqlLocalOutcome<SqlBackup>> {
    const exists = await this.session.databaseExists(request.database);

    if (!exists.ok) {
      return exists;
    }

    if (!exists.value) {
      return refuse(404, `No database ${request.database} in this instance`);
    }

    const taken = await this.session.query(backupSql(request.database, this.files.pathOf(id)));

    if (!taken.ok) {
      return refuse(422, `Backing up ${request.database} failed: ${taken.reason}`);
    }

    await this.saveOrDiscard({ id, label: request.label ?? null, kind, database: request.database, createdAt: this.now().toISOString() });
    await this.pruneAutomatic(kind);

    return this.saved(id);
  }

  list(): Promise<SqlBackup[]> {
    return this.files.list();
  }

  /** The backup `id` names; the word template stands for the template of `database`. */
  resolve(id: string, database: string): Promise<SqlLocalOutcome<SqlBackup>> {
    return id === "template" ? this.byId(templateIdOf(database), `No template backup of ${database}: load a snapshot into it first`) : this.byId(id, `No backup ${id}`);
  }

  async delete(id: string): Promise<SqlLocalOutcome<null>> {
    const found = await this.byId(id, `No backup ${id}`);

    if (!found.ok) {
      return found;
    }

    if (found.value.kind === "template") {
      return refuse(409, `${id} is the template of ${found.value.database}: a new load replaces it, but it can't be deleted`);
    }

    await this.files.remove(id);

    return succeed(null);
  }

  // A .bak without its description is listed by nobody and would stay in the volume for good.
  private async saveOrDiscard(meta: BackupMeta): Promise<void> {
    try {
      await this.files.save(meta);
    } catch (error) {
      await this.files.remove(meta.id).catch(() => undefined);

      throw error;
    }
  }

  private async byId(id: string, missing: string): Promise<SqlLocalOutcome<SqlBackup>> {
    const valid = validateBackupId(id);

    if (!valid.ok) {
      return valid;
    }

    const found = await this.files.find(id);

    return found ? succeed(found) : refuse(404, missing);
  }

  private async saved(id: string): Promise<SqlLocalOutcome<SqlBackup>> {
    const backup = await this.files.find(id);

    return backup ? succeed(backup) : refuse(422, `Backup ${id} was taken but its file is not in the backup folder`);
  }

  private async pruneAutomatic(kind: BackupKind): Promise<void> {
    if (kind !== "auto") {
      return;
    }

    const automatic = (await this.files.list()).filter((backup) => backup.kind === "auto");

    await Promise.all(automatic.slice(MAX_AUTO_BACKUPS).map((backup) => this.files.remove(backup.id)));
  }

  // Sorts by time and stays unique when two backups are taken within a second.
  private newId(): string {
    const stamp = this.now().toISOString().replace(/[-:]/g, "").slice(0, 15);

    return `${stamp}-${randomBytes(4).toString("hex")}`;
  }
}
