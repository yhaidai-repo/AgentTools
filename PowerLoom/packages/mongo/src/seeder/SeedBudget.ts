import type { MongoSeedLimits } from "./models/MongoSeedLimits";
import type { SeedStop } from "./models/SeedStop";

// What a copy may still spend: documents, bytes and time. A collection's documents are pending until the collection is
// committed, so a collection that is rolled back gives its share back and the totals only ever count what was kept.
export class SeedBudget {
  private committedDocuments = 0;
  private committedBytes = 0;
  private pendingDocuments = 0;
  private pendingBytes = 0;
  private stop: SeedStop | null = null;
  private readonly deadline: number;

  constructor(
    private readonly limits: MongoSeedLimits,
    private readonly now: () => number = Date.now,
  ) {
    this.deadline = now() + limits.maxTimeMs;
  }

  get stoppedBy(): SeedStop | null {
    return this.stop;
  }

  /** Whether a collection of this many documents still fits, judged before it is read. */
  fits(documents: number): boolean {
    return this.committedDocuments + this.pendingDocuments + documents <= this.limits.maxDocuments;
  }

  /** Takes one document of this size; the reason it can't be taken, or null. A refusal stops the copy for good. */
  take(bytes: number): SeedStop | null {
    this.stop = this.stop ?? this.reasonToStop(bytes);

    if (this.stop) {
      return this.stop;
    }

    this.pendingDocuments += 1;
    this.pendingBytes += bytes;

    return null;
  }

  /** Stops the copy for good once the time limit has passed: asked before each collection, so a collection that has no documents or a slow count respects it too. */
  checkTime(): void {
    if (this.now() > this.deadline) {
      this.stopFor("time");
    }
  }

  /** Marks the stop reason without taking anything (a collection that doesn't fit, an error). */
  stopFor(reason: SeedStop): void {
    this.stop = this.stop ?? reason;
  }

  /** The collection was kept: its pending documents and bytes count. Returns them. */
  commit(): { documents: number; bytes: number } {
    const kept = { documents: this.pendingDocuments, bytes: this.pendingBytes };

    this.committedDocuments += kept.documents;
    this.committedBytes += kept.bytes;
    this.pendingDocuments = 0;
    this.pendingBytes = 0;

    return kept;
  }

  /** The collection was not kept: what it had taken is given back. */
  rollback(): void {
    this.pendingDocuments = 0;
    this.pendingBytes = 0;
  }

  get documents(): number {
    return this.committedDocuments;
  }

  get bytes(): number {
    return this.committedBytes;
  }

  private reasonToStop(bytes: number): SeedStop | null {
    if (this.now() > this.deadline) {
      return "time";
    }

    if (this.committedDocuments + this.pendingDocuments + 1 > this.limits.maxDocuments) {
      return "documents";
    }

    return this.committedBytes + this.pendingBytes + bytes > this.limits.maxBytes ? "bytes" : null;
  }
}
