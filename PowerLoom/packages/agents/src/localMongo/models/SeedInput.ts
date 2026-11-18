// What a mongo_seed call names: the source account and database, the local connection and database, the collections and whether it is a dry run.
export interface SeedInput {
  source: string;
  target: string;
  sourceDatabase: string;
  targetDatabase: string;
  collections: unknown;
  dryRun?: boolean;
}
