/** Where a call lands (callRound): the round of the target's task (null for a node outside any loop), or why the call is refused. */
export interface CallRound {
  round: number | null;
  refusal: string | null;
}
