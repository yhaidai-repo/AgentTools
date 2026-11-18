// How one call runs: the database it works in, and whether the transaction is rolled back at the end.
export interface MongoWriteOptions {
  database: string;
  dryRun?: boolean;
}
