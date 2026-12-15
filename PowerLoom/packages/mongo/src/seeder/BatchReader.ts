import type { Document, FindCursor } from "mongodb";
import { loadMongo } from "../loadMongo";
import type { Batch } from "./models/Batch";
import type { SeedBudget } from "./SeedBudget";

// A batch is cut when it holds this many bytes, whatever its document count.
const MAX_BATCH_BYTES = 8 * 1024 * 1024;

// Reads a source cursor in batches, taking each document from the budget first: when the budget says no, the reader stops
// and the budget says why. The cursor is made with promoteValues and promoteLongs off (see seedCollection), so the documents
// are still BSON values (Int32, Double, Long, Decimal128 …) and are written back as the types they were.
export class BatchReader {
  constructor(
    private readonly cursor: FindCursor<Document>,
    private readonly budget: SeedBudget,
    private readonly batchDocuments: number,
  ) {}

  /** The next batch, or null when the cursor is read to its end or the budget stopped the copy. */
  async next(): Promise<Batch | null> {
    const batch: Batch = { documents: [], bytes: 0 };

    while (this.hasRoom(batch) && (await this.readInto(batch))) {
      // each step adds one document
    }

    return batch.documents.length > 0 ? batch : null;
  }

  private hasRoom(batch: Batch): boolean {
    return !this.budget.stoppedBy && batch.documents.length < this.batchDocuments && batch.bytes < MAX_BATCH_BYTES;
  }

  // True when one more document was taken into the batch; false at the end of the cursor or when the budget refused it.
  private async readInto(batch: Batch): Promise<boolean> {
    const document = await this.cursor.tryNext();

    return document !== null && this.add(batch, document, await bsonSizeOf(document));
  }

  private add(batch: Batch, document: Document, bytes: number): boolean {
    if (this.budget.take(bytes)) {
      return false;
    }

    batch.documents.push(document);
    batch.bytes += bytes;

    return true;
  }
}

async function bsonSizeOf(document: Document): Promise<number> {
  const { BSON } = await loadMongo();

  return BSON.calculateObjectSize(document);
}
