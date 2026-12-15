import type { ClientSession, Document, MongoClient } from "mongodb";
import { loadMongo } from "../loadMongo";
import type { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import type { MongoOperation } from "./models/MongoOperation";
import type { MongoOperationResult } from "./models/MongoOperationResult";
import type { MongoWriteAnswer } from "./models/MongoWriteAnswer";
import type { MongoWriteLimits } from "./models/MongoWriteLimits";
import type { MongoWriteOptions } from "./models/MongoWriteOptions";
import type { MongoWritePlan } from "./models/MongoWritePlan";
import { commitProblem } from "./mongoCommit";
import { failureOf } from "./mongoWriteFailure";
import { reachedBy, runOperation } from "./mongoOperationRunner";
import { DEFAULT_LIMITS, callProblem } from "./operationProblems";

const CONNECT_TIMEOUT_MS = 15_000;
const SOCKET_TIMEOUT_MS = 120_000;
const TRANSACTION_TIMEOUT_MS = 60_000;

// Changes a LOCAL Mongo for agents (Local Mongo, user decision 2026-11-18), as SqlWriter changes a local SQL Server. The host
// check runs on every call, so a saved connection edited to point at a remote server stops working at once; the operations run
// in order in ONE transaction on the replica set that is committed at the end, or rolled back whole on any error, or always
// for a dry run. Nothing here replaces the server's own permissions: the login of a started server is its root user.
export class MongoWriter {
  constructor(
    private readonly gate: LocalMongoHostGate,
    private readonly limits: MongoWriteLimits = DEFAULT_LIMITS,
  ) {}

  async execute(connectionString: string, operations: MongoOperation[], options: MongoWriteOptions): Promise<MongoWriteAnswer> {
    const plan = await this.planOf(connectionString, operations, options.database);

    if (!plan.ok) {
      return { ok: false, message: plan.message, refused: true };
    }

    return this.executePlan(plan, options);
  }

  // The gate in front of every call: the host the driver would connect to, then the database, the sizes and each operation.
  private async planOf(connectionString: string, operations: MongoOperation[], database: string): Promise<MongoWritePlan> {
    const target = await this.gate.check(connectionString);

    if (!target.ok) {
      return target;
    }

    const problem = callProblem(database, operations, this.limits);

    return problem ? { ok: false, message: problem } : this.deserialized(target.connectionString, operations);
  }

  // Extended JSON becomes what the driver writes (ObjectId, Date, …); a malformed one is a refusal, nothing ran.
  private async deserialized(connectionString: string, operations: MongoOperation[]): Promise<MongoWritePlan> {
    const { BSON } = await loadMongo();

    try {
      return { ok: true, connectionString, operations: BSON.EJSON.deserialize(operations as unknown as Document, { relaxed: true }) as unknown as MongoOperation[] };
    } catch (error) {
      return { ok: false, message: `Refused: the operations are not valid Extended JSON (${(error as Error).message}).` };
    }
  }

  private async executePlan(plan: Extract<MongoWritePlan, { ok: true }>, options: MongoWriteOptions): Promise<MongoWriteAnswer> {
    const { MongoClient } = await loadMongo();
    const client = new MongoClient(plan.connectionString, { serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS, connectTimeoutMS: CONNECT_TIMEOUT_MS, socketTimeoutMS: SOCKET_TIMEOUT_MS, maxPoolSize: 1 });
    const session = client.startSession();

    try {
      await client.connect();

      return await this.runInTransaction(client, session, plan.operations, options);
    } catch (error) {
      return failureOf(error);
    } finally {
      await session.endSession().catch(() => undefined);
      await client.close().catch(() => undefined);
    }
  }

  private async runInTransaction(client: MongoClient, session: ClientSession, operations: MongoOperation[], options: MongoWriteOptions): Promise<MongoWriteAnswer> {
    session.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, maxCommitTimeMS: TRANSACTION_TIMEOUT_MS });

    try {
      const results = await this.runAll(client, session, operations, options.database);
      const refusal = this.capProblem(results);

      return refusal ? await this.refusedAndRolledBack(session, refusal) : await this.finished(session, results, options);
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);

      throw error;
    }
  }

  private async runAll(client: MongoClient, session: ClientSession, operations: MongoOperation[], database: string): Promise<MongoOperationResult[]> {
    const results: MongoOperationResult[] = [];

    for (const operation of operations) {
      results.push(await runOperation(client.db(database), session, operation));
    }

    return results;
  }

  // The documents a filter reaches are only known once it ran: a call over the cap is rolled back, never kept.
  private capProblem(results: MongoOperationResult[]): string | null {
    const reached = results.reduce((total, result) => total + reachedBy(result), 0);

    return reached > this.limits.maxDocuments ? `Refused: the operations reach ${reached} documents; at most ${this.limits.maxDocuments} in one call. Nothing was changed: narrow the filters or split the work.` : null;
  }

  private async refusedAndRolledBack(session: ClientSession, message: string): Promise<MongoWriteAnswer> {
    await session.abortTransaction();

    return { ok: false, message, refused: true };
  }

  private async finished(session: ClientSession, results: MongoOperationResult[], options: MongoWriteOptions): Promise<MongoWriteAnswer> {
    if (options.dryRun === true) {
      await session.abortTransaction();
    } else {
      const unanswered = await commitProblem(session);

      if (unanswered) {
        return { ok: false, message: unanswered };
      }
    }

    return { ok: true, execution: { database: options.database, committed: options.dryRun !== true, operations: results } };
  }
}
