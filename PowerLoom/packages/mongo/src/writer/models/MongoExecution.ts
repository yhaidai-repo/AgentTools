import type { MongoOperationResult } from "./MongoOperationResult";

// A call that ran: each operation in order, and whether the transaction was committed (false = a dry run, rolled back).
export interface MongoExecution {
  database: string;
  committed: boolean;
  operations: MongoOperationResult[];
}
