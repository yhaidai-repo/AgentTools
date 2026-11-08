// What the Runs page is narrowed to: the runs of one flow's executions, or of one execution.
export interface RunScope {
  kind: "flow" | "execution";
  id: string;
  /** What the chip shows: the flow's name, or the execution's id. */
  label: string;
  /** An execution's start, where its runs list from (no period applies); unset for a flow. */
  startedAt?: Date;
}
