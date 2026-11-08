import type { BackupKind } from "./BackupKind";

// A backup of one database, a file in the instance's backup volume.
export interface SqlBackup {
  id: string;
  label: string | null;
  kind: BackupKind;
  database: string;
  createdAt: string;
  sizeBytes: number;
}
