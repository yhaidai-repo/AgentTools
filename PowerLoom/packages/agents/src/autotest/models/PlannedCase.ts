// One case of the test plan: an acceptance criterion proven by a test case's steps, or by steps the agent wrote.
export interface PlannedCase {
  /** TC-<id> when it comes from an ADO test case; "agent" when the agent wrote it; PBI-<id> when it retests that bug; CASE-<n> when it is a saved case of the repo's suite. */
  ref: string;
  title: string;
  criterion: string;
  steps: string[];
  data: string;
  expected: string;
  /** blocked: an open finding stops it; the task that unblocks it is named. */
  state: "planned" | "blocked";
  blockedBy: string | null;
  /** The feature (slug) whose saved cases the case joins. Absent in reports written before the suite, and in a regression's. */
  feature?: string | null;
  /** Where the criterion comes from (PBI AC, a feature note's heading, TC-<id>), saved with the case. */
  source?: string | null;
  /** The catalogue repo whose suite keeps the case; null: the run's only repo. */
  repo?: string | null;
  /** Why the run changes the text of a saved case (a ref CASE-<n>). */
  changeReason?: string | null;
  /** The case's id in the suite once the commit saved it: `<repo folder>/CASE-nnn`; null when it wasn't saved. */
  suiteId?: string | null;
}
