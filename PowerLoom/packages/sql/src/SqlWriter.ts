import type sql from "mssql";
import { MssqlWriteSession } from "./MssqlWriteSession";
import { answerOrNone, noProvisionedHosts, type ProvisionedHostsSource } from "./provisionedSqlHosts";
import { failureOf } from "./SqlReader";
import { localTargetOf, resolvesToLoopback, type HostResolver } from "./localServer";
import { splitBatches } from "./splitBatches";
import { writeBatchProblem } from "./writeBatchProblem";
import type { BatchOutcome } from "./models/BatchOutcome";
import type { BatchRun } from "./models/BatchRun";
import type { ExecuteOptions } from "./models/ExecuteOptions";
import type { SqlExecuteAnswer } from "./models/SqlExecuteAnswer";
import type { SqlExecution } from "./models/SqlExecution";
import type { SqlFailure } from "./models/SqlFailure";
import type { WritePlan } from "./models/WritePlan";
import type { WriteSession } from "./models/WriteSession";

// What one script may cost (user decision 2026-11-06): no row cap on a write, but a connection that doesn't answer,
// a batch that runs too long and a script that runs too long in all are cut off and rolled back.
const CONNECT_TIMEOUT_MS = 10_000;
const BATCH_TIMEOUT_MS = 120_000;
const SCRIPT_TIMEOUT_MS = 300_000;
const MAX_RESULT_SETS = 10;
const MAX_MESSAGES = 50;

const ROLLED_BACK = "\n\nThe whole script was rolled back: nothing changed.";
const TRANSACTION_ENDED = "A statement ended or nested the transaction, e.g. a COMMIT or ROLLBACK inside EXEC. Changes made before it may be saved already, and a dry run can't undo them.";

// What SQL Server answers when a statement or an EXEC leaves the transaction other than it found it: the count after an
// EXECUTE differs (266), a COMMIT or ROLLBACK has no transaction to end (3902, 3903). The rollback is not certain then.
const TRANSACTION_ENDED_ERRORS = new Set([266, 3902, 3903]);

export type SessionOpener = (config: sql.config) => Promise<WriteSession>;

// Changes a LOCAL SQL Server for agents (Local SQL, user decision 2026-11-06). The host check runs on every call, so a
// saved connection edited to point at a remote server stops working at once; the script runs as GO-separated batches in
// one transaction that is committed at the end, or rolled back on any error, or always for a dry run. Nothing here
// replaces the database's own permissions: use a login that can touch only the local databases.
export class SqlWriter {
  constructor(
    private readonly open: SessionOpener = MssqlWriteSession.open,
    private readonly resolveHost?: HostResolver,
    // PowerLoom's own record of the SQL containers it started: their names count as local, nothing else does.
    private readonly provisionedHosts: ProvisionedHostsSource = noProvisionedHosts,
  ) {}

  async execute(connectionString: string, script: string, options: ExecuteOptions = {}): Promise<SqlExecuteAnswer> {
    const plan = await this.planOf(connectionString, script);

    if (!plan.ok) {
      return { ok: false, message: plan.message, refused: true };
    }

    return this.executePlan(plan, options);
  }

  // The gate in front of every call: the host the driver would connect to, whether this PC resolves it to loopback,
  // then the script.
  private async planOf(connectionString: string, script: string): Promise<WritePlan> {
    const provisioned = await answerOrNone(this.provisionedHosts);
    const target = await localTargetOf(connectionString, provisioned);

    if (!target.ok) {
      return target;
    }

    if (!(await resolvesToLoopback(target.host, provisioned, this.resolveHost))) {
      return { ok: false, message: `Refused: "${target.host}" doesn't resolve to this PC's loopback address. Nothing was run.` };
    }

    const split = splitBatches(script);

    if (!split.ok) {
      return split;
    }

    const problem = scriptProblem(split.batches);

    return problem ? { ok: false, message: problem } : { ok: true, config: target.config, batches: split.batches };
  }

  private async executePlan(plan: Extract<WritePlan, { ok: true }>, options: ExecuteOptions): Promise<SqlExecuteAnswer> {
    let session: WriteSession | null = null;

    try {
      session = await this.open(writeConfigOf(plan.config, options.database));

      return await runInTransaction(session, plan.batches, options.dryRun === true);
    } catch (error) {
      return failureOf(error);
    } finally {
      await session?.close().catch(() => undefined);
    }
  }
}

function scriptProblem(batches: string[]): string | null {
  if (batches.length === 0) {
    return "The script is empty.";
  }

  return batches.map(writeBatchProblem).find((problem) => problem !== null) ?? null;
}

// The checked config with the writer's limits on top; a chosen database goes into the driver's config, never into the
// SQL text, so its name can't change the script.
export function writeConfigOf(parsed: sql.config, database?: string): sql.config {
  const chosen = database?.trim();

  return {
    ...parsed,
    database: chosen || parsed.database,
    connectionTimeout: CONNECT_TIMEOUT_MS,
    requestTimeout: BATCH_TIMEOUT_MS,
    arrayRowMode: true,
    pool: { min: 0, max: 1 },
    options: { ...parsed.options, readOnlyIntent: false },
  };
}

async function runInTransaction(session: WriteSession, batches: string[], dryRun: boolean): Promise<SqlExecuteAnswer> {
  await session.begin();

  const run = await runBatches(session, batches);

  if (!run.ok) {
    await rollbackQuietly(session);

    return run;
  }

  const failure = await endTransaction(session, dryRun);

  return failure ?? { ok: true, execution: executionOf(run.outcomes, dryRun) };
}

async function runBatches(session: WriteSession, batches: string[]): Promise<BatchRun> {
  const deadline = Date.now() + SCRIPT_TIMEOUT_MS;
  const outcomes: BatchOutcome[] = [];

  for (const [index, batch] of batches.entries()) {
    const failure = Date.now() > deadline ? timedOut() : await failureOfBatch(session, batch, outcomes);

    if (failure) {
      return { ...failure, message: `${batchLabel(index, batches.length)}${failure.message}` };
    }
  }

  return { ok: true, outcomes };
}

function batchLabel(index: number, count: number): string {
  return count > 1 ? `Batch ${index + 1} of ${count}: ` : "";
}

// Runs the batch and keeps its outcome; the failure when the server refused it, or when it left the transaction other
// than it found it.
async function failureOfBatch(session: WriteSession, batch: string, outcomes: BatchOutcome[]): Promise<SqlFailure | null> {
  try {
    outcomes.push(await session.runBatch(batch));

    return await transactionBroken(session);
  } catch (error) {
    return failureAfterBatch(failureOf(error));
  }
}

// The server refused the batch: the script is rolled back, unless the error says a statement ended the transaction.
function failureAfterBatch(failure: SqlFailure): SqlFailure {
  const endedIt = failure.errors?.some((entry) => TRANSACTION_ENDED_ERRORS.has(entry.number)) ?? false;

  return endedIt ? { ...failure, message: `${failure.message}\n\n${TRANSACTION_ENDED}` } : withRolledBack(failure);
}

// A COMMIT or ROLLBACK that hid in dynamic SQL ends the transaction, and changes before it are saved for good.
async function transactionBroken(session: WriteSession): Promise<SqlFailure | null> {
  const open = await session.openTransactions();

  if (open === 1) {
    return null;
  }

  return { ok: false, message: `${TRANSACTION_ENDED} (Open transactions: ${open}.)` };
}

function timedOut(): SqlFailure {
  return withRolledBack({ ok: false, message: `The script ran longer than ${SCRIPT_TIMEOUT_MS / 1000} s in all.` });
}

// Null when the transaction ended as asked: committed, or rolled back for a dry run.
async function endTransaction(session: WriteSession, dryRun: boolean): Promise<SqlFailure | null> {
  try {
    await (dryRun ? session.rollback() : session.commit());

    return null;
  } catch (error) {
    await rollbackQuietly(session);

    return withRolledBack(failureOf(error));
  }
}

// A transaction the server aborted is rolled back already, and its rollback call throws.
async function rollbackQuietly(session: WriteSession): Promise<void> {
  await session.rollback().catch(() => undefined);
}

function withRolledBack(failure: SqlFailure): SqlFailure {
  return { ...failure, message: `${failure.message}${ROLLED_BACK}` };
}

function executionOf(outcomes: BatchOutcome[], dryRun: boolean): SqlExecution {
  const resultSets = outcomes.flatMap((outcome) => outcome.resultSets);
  const omitted = outcomes.reduce((total, outcome) => total + outcome.omittedResultSets, 0) + Math.max(0, resultSets.length - MAX_RESULT_SETS);

  return {
    dryRun,
    batches: outcomes.length,
    rowsAffected: outcomes.flatMap((outcome) => outcome.rowsAffected),
    resultSets: resultSets.slice(0, MAX_RESULT_SETS),
    omittedResultSets: omitted,
    messages: outcomes.flatMap((outcome) => outcome.messages).slice(0, MAX_MESSAGES),
  };
}
