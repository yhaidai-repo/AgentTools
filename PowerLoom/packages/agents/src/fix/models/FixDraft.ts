import type { FixCommentResult } from "./FixCommentResult";

// The fix result the run reported: each comment's outcome and a summary; null until write_fix_result accepts one.
export interface FixDraft {
  result: { summary: string; comments: FixCommentResult[] } | null;
}
