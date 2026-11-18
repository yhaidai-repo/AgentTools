import { filterProblem } from "../mongoGuard";
import { collectionProblem, databaseProblem } from "../writer/operationProblems";
import type { MongoSeedCollection } from "./models/MongoSeedCollection";
import type { MongoSeedLimits } from "./models/MongoSeedLimits";
import type { MongoSeedRequest } from "./models/MongoSeedRequest";

export const DEFAULT_SEED_LIMITS: MongoSeedLimits = { maxCollections: 20, maxDocuments: 50_000, maxBytes: 100 * 1024 * 1024, maxTimeMs: 50_000, batchDocuments: 500 };

/** Why a copy may not run, or null: the databases, the list, and each collection's name, filter and limit. Nothing has been read or written yet. */
export function seedRequestProblem(request: MongoSeedRequest, limits: MongoSeedLimits): string | null {
  return sourceProblem(request.sourceDatabase) ?? databaseProblem(request.targetDatabase) ?? listProblem(request.collections, limits) ?? request.collections.map(collectionSpecProblem).find((problem) => problem !== null) ?? null;
}

// The source may be any database the login reads, the server's own included (reading `admin` is the read tools' business);
// only the name has to be one.
function sourceProblem(database: string): string | null {
  return /^[A-Za-z0-9_-]{1,63}$/.test(database) ? null : "Refused: a source database name is 1 to 63 letters, digits, '_' or '-'.";
}

function listProblem(collections: MongoSeedCollection[], limits: MongoSeedLimits): string | null {
  if (collections.length === 0) {
    return "Refused: the list of collections is empty.";
  }

  if (collections.length > limits.maxCollections) {
    return `Refused: ${collections.length} collections in one call; at most ${limits.maxCollections}. Split them over calls.`;
  }

  const names = collections.map((entry) => entry.collection);

  return new Set(names).size === names.length ? null : "Refused: a collection is named twice.";
}

function collectionSpecProblem(entry: MongoSeedCollection, index: number): string | null {
  const where = `collection ${index + 1} (${entry.collection})`;

  return collectionProblem(entry.collection, where) ?? limitProblem(entry.limit, where) ?? filterSpecProblem(entry.filter, where);
}

function limitProblem(limit: number | undefined, where: string): string | null {
  return limit === undefined || (Number.isInteger(limit) && limit >= 1) ? null : `Refused: the limit of ${where} must be a whole number of at least 1.`;
}

// The read guard's own check: the filter runs on the source, where server-side JavaScript is never allowed.
function filterSpecProblem(filter: Record<string, unknown> | undefined, where: string): string | null {
  const problem = filterProblem(filter ?? {});

  return problem ? `Refused: the filter of ${where}: ${problem}` : null;
}
