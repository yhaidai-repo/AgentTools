// A backup of one database of a Local SQL Server container; `kind` is template, manual or auto.
export interface SqlBackup {
  id: string;
  label: string | null;
  kind: string;
  database: string;
  createdAt: string;
  sizeBytes: number;
}
