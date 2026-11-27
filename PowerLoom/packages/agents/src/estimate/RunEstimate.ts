import { createHash } from "node:crypto";
import type { EstimateDraft } from "./models/EstimateDraft";
import type { PendingEstimate } from "./models/PendingEstimate";

// The estimate one run recorded: the latest call counts. It is written with the run's other outputs once the run succeeds,
// or earlier when the run forecasts the schedule with it.
export class RunEstimate {
  private recorded: EstimateDraft | null = null;
  private revision = 0;
  private writtenRevision = 0;

  /** `isOffered`: the run has record_estimate (its agent's grant). */
  constructor(readonly isOffered: boolean) {}

  get latest(): EstimateDraft | null {
    return this.recorded;
  }

  /** Offered but not called: a run that must estimate (refinement) isn't complete then. */
  get isMissing(): boolean {
    return this.isOffered && this.recorded === null;
  }

  get pending(): PendingEstimate | null {
    if (!this.recorded || this.revision === this.writtenRevision) {
      return null;
    }

    return { draft: this.recorded, revision: this.revision, stepKey: stepKeyOf(this.revision, this.recorded) };
  }

  record(estimate: EstimateDraft): void {
    this.recorded = estimate;
    this.revision += 1;
  }

  markWritten(written: PendingEstimate): void {
    this.writtenRevision = written.revision;
  }
}

// PowerLoom answers a step key it has seen with what it stored then: the content keeps another estimate from being taken for it.
function stepKeyOf(revision: number, estimate: EstimateDraft): string {
  return `estimate:${revision}:${createHash("sha256").update(JSON.stringify(estimate)).digest("hex")}`;
}
