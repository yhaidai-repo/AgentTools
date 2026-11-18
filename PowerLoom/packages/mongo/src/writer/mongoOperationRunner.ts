import type { ClientSession, Db, Document } from "mongodb";
import type { MongoOperation } from "./models/MongoOperation";
import type { MongoOperationResult } from "./models/MongoOperationResult";

// The ids an insert reports are listed up to here; the count is always whole.
const MAX_REPORTED_IDS = 100;

/** Runs one operation inside the session's transaction and says what the server did. */
export async function runOperation(database: Db, session: ClientSession, operation: MongoOperation): Promise<MongoOperationResult> {
  const collection = database.collection(operation.collection);

  switch (operation.op) {
    case "insertMany":
      return insertedResult(operation, await collection.insertMany(operation.documents as Document[], { session }));
    case "updateMany": {
      const updated = await collection.updateMany(operation.filter, operation.update, { session });

      return { op: operation.op, collection: operation.collection, matched: updated.matchedCount, modified: updated.modifiedCount };
    }
    case "replaceOne": {
      const replaced = await collection.replaceOne(operation.filter, operation.replacement, { session });

      return { op: operation.op, collection: operation.collection, matched: replaced.matchedCount, modified: replaced.modifiedCount };
    }
    case "deleteMany": {
      const removed = await collection.deleteMany(operation.filter, { session });

      return { op: operation.op, collection: operation.collection, deleted: removed.deletedCount };
    }
    default:
      throw new Error(`Refused: ${String((operation as { op?: unknown }).op)} is not an operation this writer runs.`);
  }
}

/** The documents an operation reached, for the cap on one call. */
export function reachedBy(result: MongoOperationResult): number {
  return (result.inserted ?? 0) + (result.matched ?? 0) + (result.deleted ?? 0);
}

function insertedResult(operation: MongoOperation, inserted: { insertedCount: number; insertedIds: Record<number, unknown> }): MongoOperationResult {
  const ids = Object.values(inserted.insertedIds).map(String);

  return { op: operation.op, collection: operation.collection, inserted: inserted.insertedCount, insertedIds: ids.slice(0, MAX_REPORTED_IDS) };
}
