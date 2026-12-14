import type { Document, MongoClient } from "mongodb";
import { loadMongo } from "../loadMongo";
import type { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import { serverErrorCode } from "../serverErrorCode";
import type { MongoSeedAnswer } from "./models/MongoSeedAnswer";
import type { MongoSeedCollection } from "./models/MongoSeedCollection";
import type { MongoSeedCollectionResult } from "./models/MongoSeedCollectionResult";
import type { MongoSeedLimits } from "./models/MongoSeedLimits";
import type { MongoSeedRequest } from "./models/MongoSeedRequest";
import { SeedBudget } from "./SeedBudget";
import type { SeedContext } from "./models/SeedContext";
import { seedCollection } from "./seedCollection";
import { DEFAULT_SEED_LIMITS, seedRequestProblem } from "./seedProblems";

const CONNECT_TIMEOUT_MS = 15_000;
const SOCKET_TIMEOUT_MS = 120_000;
const DENIED_CODES = [13, 18];

// Seeds a LOCAL Mongo from another server for agents (Local Mongo stage 3, user decision 2026-11-18, F-190: a copy from a dev
// server is allowed, unrestricted). The source is only read (find, count, listIndexes) with the read guards on its filters; the
// target's host is checked on every call, like MongoWriter's. Each collection is one transaction on the target, so a cap, the
// time limit or an error never leaves half a collection; the caps are on collections, documents, bytes and time.
export class MongoSeeder {
  constructor(
    private readonly gate: LocalMongoHostGate,
    private readonly limits: MongoSeedLimits = DEFAULT_SEED_LIMITS,
    private readonly now: () => number = Date.now,
  ) {}

  async seed(sourceConnectionString: string, targetConnectionString: string, request: MongoSeedRequest): Promise<MongoSeedAnswer> {
    const target = await this.gate.check(targetConnectionString);

    if (!target.ok) {
      return { ok: false, message: target.message, refused: true };
    }

    const problem = seedRequestProblem(request, this.limits);

    if (problem) {
      return { ok: false, message: problem, refused: true };
    }

    return this.copy(sourceConnectionString, target.connectionString, await this.deserialized(request));
  }

  // Filters may use Extended JSON ({ "$oid": … }, { "$date": … }); the guards ran on the plain text of the request first.
  private async deserialized(request: MongoSeedRequest): Promise<MongoSeedRequest> {
    const { BSON } = await loadMongo();

    return BSON.EJSON.deserialize(request as unknown as Document, { relaxed: true }) as unknown as MongoSeedRequest;
  }

  private async copy(sourceString: string, targetString: string, request: MongoSeedRequest): Promise<MongoSeedAnswer> {
    const source = await this.client(sourceString);
    const target = await this.client(targetString);

    try {
      await Promise.all([source.connect(), target.connect()]);

      return await this.copyAll(source, target, request);
    } catch (error) {
      return failureOf(error);
    } finally {
      await Promise.all([source.close().catch(() => undefined), target.close().catch(() => undefined)]);
    }
  }

  private async copyAll(source: MongoClient, target: MongoClient, request: MongoSeedRequest): Promise<MongoSeedAnswer> {
    const budget = new SeedBudget(this.limits, this.now);
    const context: SeedContext = { source: source.db(request.sourceDatabase), target: target.db(request.targetDatabase), client: target, budget, limits: this.limits, dryRun: request.dryRun === true };
    const collections = await this.copyEach(context, request.collections);

    return { ok: true, execution: { sourceDatabase: request.sourceDatabase, targetDatabase: request.targetDatabase, dryRun: request.dryRun === true, collections, ...(budget.stoppedBy ? { stoppedBy: budget.stoppedBy } : {}) } };
  }

  // One collection after the other, in the order asked; once the copy has stopped (or its time is up) the rest are not started.
  private async copyEach(context: SeedContext, entries: MongoSeedCollection[]): Promise<MongoSeedCollectionResult[]> {
    const results: MongoSeedCollectionResult[] = [];

    for (const entry of entries) {
      results.push(await seedCollection(context, entry));
    }

    return results;
  }

  private async client(connectionString: string): Promise<MongoClient> {
    const { MongoClient } = await loadMongo();

    return new MongoClient(connectionString, { serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS, connectTimeoutMS: CONNECT_TIMEOUT_MS, socketTimeoutMS: SOCKET_TIMEOUT_MS, maxPoolSize: 2 });
  }
}

function failureOf(error: unknown): MongoSeedAnswer {
  const text = (error as Error).message.trim();

  return { ok: false, message: `${/[.!?]$/.test(text) ? text : `${text}.`} Nothing was copied.`, denied: DENIED_CODES.includes(serverErrorCode(error)) };
}
