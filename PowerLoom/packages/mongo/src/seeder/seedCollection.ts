import type { ClientSession, Db, Document, FindCursor } from "mongodb";
import { commitProblem } from "../writer/mongoCommit";
import { failureOf } from "../writer/mongoWriteFailure";
import { BatchReader } from "./BatchReader";
import type { Batch } from "./models/Batch";
import type { MongoSeedCollection } from "./models/MongoSeedCollection";
import type { MongoSeedCollectionResult } from "./models/MongoSeedCollectionResult";
import type { SeedContext } from "./models/SeedContext";
import { copyIndexes, countIndexes } from "./seedIndexes";
import { limitNameOf, skipped, skippedAfterStop } from "./seedResults";

const QUERY_TIMEOUT_MS = 30_000;
const EMPTY_SOURCE = "source returned 0 documents; nothing replaced. Check the collection name, the database and the filter.";

// Copies one collection. Each collection is its own transaction on the target: its documents (and the emptying that `replace`
// asks for) are kept together or not at all, so a cap, the time limit or an error never leaves half a collection. A
// transaction can't create indexes on a collection that exists, so they are made after the commit. A dry run reads the same
// documents under the same caps and writes nothing.
export async function seedCollection(context: SeedContext, entry: MongoSeedCollection): Promise<MongoSeedCollectionResult> {
  context.budget.checkTime();

  if (context.budget.stoppedBy) {
    return skippedAfterStop(entry, context.budget.stoppedBy);
  }

  const expected = await expectedCount(context.source, entry);

  return notWorthStarting(context, entry, expected) ?? (await attempt(context, entry));
}

// A collection the caps leave no room for is not started; and `replace` of a source that returned nothing (a typo in the name,
// the wrong database, a filter that matches nothing) would only empty the target, so it is left alone.
function notWorthStarting(context: SeedContext, entry: MongoSeedCollection, expected: number): MongoSeedCollectionResult | null {
  if (!context.budget.fits(expected)) {
    context.budget.stopFor("documents");

    return skipped(entry, `${expected} documents would pass the cap of ${context.limits.maxDocuments} documents per call; nothing of this collection was copied. Narrow the filter or lower the limit.`, "documents");
  }

  return entry.replace === true && expected === 0 ? skipped(entry, EMPTY_SOURCE) : null;
}

async function attempt(context: SeedContext, entry: MongoSeedCollection): Promise<MongoSeedCollectionResult> {
  const replaced = entry.replace === true ? await context.target.collection(entry.collection).countDocuments({}) : undefined;

  try {
    return context.dryRun ? await scanned(context, entry, replaced) : await copied(context, entry, replaced);
  } catch (error) {
    context.budget.rollback();
    context.budget.stopFor("error");

    const failure = failureOf(error);

    return { collection: entry.collection, status: "failed", documents: 0, bytes: 0, stoppedBy: "error", note: failure.ok ? "" : failure.message };
  }
}

// The documents the filter reaches, up to the limit: known before reading.
function expectedCount(source: Db, entry: MongoSeedCollection): Promise<number> {
  return source.collection(entry.collection).countDocuments(entry.filter ?? {}, { ...(entry.limit === undefined ? {} : { limit: entry.limit }), maxTimeMS: QUERY_TIMEOUT_MS });
}

// promoteValues and promoteLongs off: the driver hands back Int32, Double, Long and the rest as BSON values, not as JS numbers
// (which would turn a Long or a whole-number Double into an int32 on the way), so the target gets the very types the source had.
function cursorOf(context: SeedContext, entry: MongoSeedCollection): FindCursor<Document> {
  return context.source.collection(entry.collection).find(entry.filter ?? {}, { ...(entry.limit === undefined ? {} : { limit: entry.limit }), batchSize: context.limits.batchDocuments, maxTimeMS: QUERY_TIMEOUT_MS, promoteValues: false, promoteLongs: false, promoteBuffers: false });
}

async function scanned(context: SeedContext, entry: MongoSeedCollection, replaced: number | undefined): Promise<MongoSeedCollectionResult> {
  const reader = new BatchReader(cursorOf(context, entry), context.budget, context.limits.batchDocuments);

  await drain(reader, async () => undefined);

  return finished(context, entry, replaced, "would copy", entry.copyIndexes === true ? await countIndexes(context.source.collection(entry.collection)) : undefined);
}

async function copied(context: SeedContext, entry: MongoSeedCollection, replaced: number | undefined): Promise<MongoSeedCollectionResult> {
  const session = context.client.startSession();

  try {
    const result = await copiedInTransaction(context, session, entry, replaced);

    return result.status === "copied" && entry.copyIndexes === true ? await withIndexes(context, entry, result) : result;
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function copiedInTransaction(context: SeedContext, session: ClientSession, entry: MongoSeedCollection, replaced: number | undefined): Promise<MongoSeedCollectionResult> {
  const target = context.target.collection(entry.collection);
  const reader = new BatchReader(cursorOf(context, entry), context.budget, context.limits.batchDocuments);
  const written = { documents: 0 };

  session.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });

  try {
    if (entry.replace === true) {
      await target.deleteMany({}, { session });
    }

    await drain(reader, async (batch) => {
      await target.insertMany(batch.documents, { session });
      written.documents += batch.documents.length;
    });

    return await kept(context, session, entry, replaced, written.documents);
  } catch (error) {
    await session.abortTransaction().catch(() => undefined);

    throw error;
  }
}

// A stop in the middle of a collection rolls the whole collection back (the reader stopped because the budget said so), and so
// does a `replace` that read nothing. A commit that did not finish may still have been applied, so it is reported as unknown,
// never as "nothing written".
async function kept(context: SeedContext, session: ClientSession, entry: MongoSeedCollection, replaced: number | undefined, written: number): Promise<MongoSeedCollectionResult> {
  if (context.budget.stoppedBy) {
    await session.abortTransaction();

    return finished(context, entry, replaced, "copied", undefined);
  }

  if (entry.replace === true && written === 0) {
    await session.abortTransaction();

    return skipped(entry, EMPTY_SOURCE);
  }

  const unanswered = await commitProblem(session);

  if (unanswered) {
    context.budget.rollback();
    context.budget.stopFor("error");

    return { collection: entry.collection, status: "failed", documents: 0, bytes: 0, stoppedBy: "error", note: unanswered };
  }

  return finished(context, entry, replaced, "copied", undefined);
}

function finished(context: SeedContext, entry: MongoSeedCollection, replaced: number | undefined, status: "copied" | "would copy", indexes: number | undefined): MongoSeedCollectionResult {
  const stoppedBy = context.budget.stoppedBy;

  if (stoppedBy) {
    context.budget.rollback();

    return { collection: entry.collection, status: "stopped", documents: 0, bytes: 0, stoppedBy, note: `Stopped by the ${limitNameOf(stoppedBy)} before the end of this collection; nothing of it was ${status === "copied" ? "written" : "counted as copied"}.` };
  }

  const kept = context.budget.commit();

  return { collection: entry.collection, status, documents: kept.documents, bytes: kept.bytes, ...(replaced === undefined ? {} : { replaced }), ...(indexes === undefined ? {} : { indexes }) };
}

async function withIndexes(context: SeedContext, entry: MongoSeedCollection, result: MongoSeedCollectionResult): Promise<MongoSeedCollectionResult> {
  try {
    const made = await copyIndexes(context.source.collection(entry.collection), context.target.collection(entry.collection));

    return { ...result, indexes: made.created, ...(made.note ? { note: made.note } : {}) };
  } catch (error) {
    return { ...result, indexes: 0, note: `The documents were copied but the indexes were not: ${(error as Error).message.trim()}` };
  }
}

// Hands each batch to `write` until the reader has no more (the end of the cursor, or the budget said stop).
async function drain(reader: BatchReader, write: (batch: Batch) => Promise<void>): Promise<void> {
  let batch = await reader.next();

  while (batch) {
    await write(batch);
    batch = await reader.next();
  }
}
