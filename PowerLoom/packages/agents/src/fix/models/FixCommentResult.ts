// What the run did about one comment of the fix task: fixed (and where), or not fixed (and why).
export interface FixCommentResult {
  commentId: string;
  status: "fixed" | "not_fixed";
  reason: string;
}
