// A .bak file of the fake SQL Server: the database it was taken of and that database's tables at the time.
export interface FakeBackupFile {
  database: string;
  tables: Map<string, number>;
}
