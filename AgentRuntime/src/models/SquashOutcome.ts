/** What squashBranch did: nothing to fold (the run made no commit), the run's one commit was already the hand-over commit, the run's commits were
 *  folded into one (`folded` of them), or why it left the branch as it was. */
export type SquashOutcome =
  | { kind: "nothing" }
  | { kind: "kept"; sha: string }
  | { kind: "squashed"; sha: string; folded: number }
  | { kind: "skipped"; reason: string };
