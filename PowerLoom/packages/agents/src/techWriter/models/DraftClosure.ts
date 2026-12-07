// A draft the tech-writer ends without a merge: an existing note already holds its facts (user decision 2026-12-07).
export interface DraftClosure {
  /** Relative to the vault root, e.g. draft/pos-topic.md. */
  path: string;
  supersededBy: string;
  reason: string;
}
