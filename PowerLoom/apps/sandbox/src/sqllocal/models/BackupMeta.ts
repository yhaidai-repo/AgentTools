import type { SqlBackup } from "./SqlBackup";

// What is written beside a backup file (<id>.json): everything about it except its size, which is the file's own.
export type BackupMeta = Omit<SqlBackup, "sizeBytes">;
