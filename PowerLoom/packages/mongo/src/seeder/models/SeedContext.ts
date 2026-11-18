import type { Db, MongoClient } from "mongodb";
import type { SeedBudget } from "../SeedBudget";
import type { MongoSeedLimits } from "./MongoSeedLimits";

// What copying a collection needs: both databases, the target's client (for transactions), what is left to spend and whether to write.
export interface SeedContext {
  source: Db;
  target: Db;
  client: MongoClient;
  budget: SeedBudget;
  limits: MongoSeedLimits;
  dryRun: boolean;
}
