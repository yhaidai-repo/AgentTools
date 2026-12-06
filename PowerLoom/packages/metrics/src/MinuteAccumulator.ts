import { randomUUID } from "node:crypto";
import type { MinuteBucket } from "./models/MinuteBucket";
import type { PerformanceSample } from "./models/PerformanceSample";
import type { ResourceReading } from "./models/ResourceReading";

const MINUTE_MS = 60_000;

/** A day of minutes: the most PowerLoom takes in one post, and the most kept while it can't be reached. */
export const MAX_BUFFERED_MINUTES = 1440;

/** The minute's start, in epoch milliseconds. */
export function minuteOf(at: number): number {
  return at - (at % MINUTE_MS);
}

// The Node twin of the API's PerformanceAccumulator: only totals, no URLs or payloads. Snapshots are absolute, so a
// resent minute can't count twice; a minute PowerLoom acknowledged is dropped once it is over.
export class MinuteAccumulator {
  readonly instanceId = randomUUID();
  private readonly buckets = new Map<number, MinuteBucket>();

  constructor(private readonly now: () => number = Date.now) {}

  record(milliseconds: number): void {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) {
      return;
    }

    const bucket = this.current();

    bucket.requests += 1;
    bucket.durationMs += milliseconds;
    bucket.version += 1;
  }

  noteInProgress(count: number): void {
    const bucket = this.current();

    bucket.inProgress = Math.max(bucket.inProgress ?? 0, count);
    bucket.version += 1;
  }

  snapshot(reading: ResourceReading): PerformanceSample[] {
    this.trim();
    this.apply(reading);

    return [...this.buckets].filter(([, bucket]) => bucket.version !== bucket.savedVersion).map(([minute, bucket]) => this.sampleOf(minute, bucket));
  }

  acknowledge(samples: PerformanceSample[]): void {
    for (const sample of samples) {
      this.markSaved(Date.parse(sample.minute), sample.version);
    }
  }

  // A reading with nothing in it (a container that isn't running) adds no minute: there is nothing to show for it.
  private apply(reading: ResourceReading): void {
    if (reading.memoryBytes === null && reading.cpuMs === null && reading.inProgress === null) {
      return;
    }

    const bucket = this.current();

    if (reading.memoryBytes !== null) {
      bucket.workingSetBytes = Math.max(bucket.workingSetBytes ?? 0, reading.memoryBytes);
    }

    if (reading.cpuMs !== null) {
      bucket.cpuMs = (bucket.cpuMs ?? 0) + Math.max(reading.cpuMs, 0);
    }

    if (reading.inProgress !== null) {
      bucket.inProgress = Math.max(bucket.inProgress ?? 0, reading.inProgress);
    }

    bucket.version += 1;
  }

  private markSaved(minute: number, version: number): void {
    const bucket = this.buckets.get(minute);

    if (bucket) {
      bucket.savedVersion = Math.max(bucket.savedVersion, version);
    }
  }

  private current(): MinuteBucket {
    const minute = minuteOf(this.now());
    const existing = this.buckets.get(minute);

    if (existing) {
      return existing;
    }

    const bucket: MinuteBucket = { requests: 0, durationMs: 0, workingSetBytes: null, cpuMs: null, inProgress: null, version: 0, savedVersion: 0 };

    this.buckets.set(minute, bucket);

    return bucket;
  }

  private trim(): void {
    const minute = minuteOf(this.now());
    const oldestKept = minute - (MAX_BUFFERED_MINUTES - 1) * MINUTE_MS;

    for (const [at, bucket] of this.buckets) {
      if (at < oldestKept || (at < minute && bucket.version === bucket.savedVersion)) {
        this.buckets.delete(at);
      }
    }
  }

  private sampleOf(minute: number, bucket: MinuteBucket): PerformanceSample {
    return {
      minute: new Date(minute).toISOString(),
      instanceId: this.instanceId,
      requests: bucket.requests,
      durationMs: bucket.durationMs,
      workingSetBytes: bucket.workingSetBytes,
      cpuMs: bucket.cpuMs,
      inProgress: bucket.inProgress,
      version: bucket.version,
    };
  }
}
