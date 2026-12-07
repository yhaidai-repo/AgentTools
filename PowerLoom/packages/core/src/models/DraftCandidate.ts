// A draft the vault review reports for a person's verdict.
export interface DraftCandidate {
  /** Relative to the vault root, e.g. draft/pos-topic.md. */
  path: string;
  title: string;
  captured: string;
  reason: "draft stuck after retry" | "draft left before retries began" | "older than 14 days";
  /** Its merge tasks, for a draft PowerLoom marked; empty for one only old. */
  taskIds: string[];
}
