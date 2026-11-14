import type { StaleFinding } from "./StaleFinding";

// What the vault review decided about one due fact; applied when the run succeeds, through PowerLoom's API.
export interface FactDecision {
  vault: string;
  /** The facts register note, relative to the vault root. */
  path: string;
  id: string;
  claim: string;
  /** holds: re-dated. stale: marked Stale with `reasons`. unchecked: left as it is, out of the review's list for a while. */
  action: "holds" | "stale" | "unchecked";
  /** holds: what was checked and where. stale: why it no longer holds. unchecked: what stopped the check. */
  reasons: string;
  /** Stale only: the finding PowerLoom raises with it, for the user to fix or retire the fact. */
  finding: StaleFinding | null;
}
