import type { BackupFiles } from "../BackupFiles";
import type { SqlBackups } from "../SqlBackups";
import type { SqlSession } from "../SqlSession";
import type { SqlInstance } from "./SqlInstance";

// What one call on a running instance works with.
export interface InstanceContext {
  instance: SqlInstance;
  session: SqlSession;
  files: BackupFiles;
  backups: SqlBackups;
}
