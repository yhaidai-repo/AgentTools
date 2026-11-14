// How the agent weighed one thread another reviewer (or the author) left on the PR in Azure DevOps.
export interface ReviewerNote {
  threadId: number;
  /** covered: a comment of this review makes the same point; missed: a real point this review didn't make; disagree:
   *  the point is wrong; not_applicable: no review point (a question answered, praise, a copy of this review). */
  verdict: "covered" | "missed" | "disagree" | "not_applicable";
  coveredBy: string | null;
  note: string;
  /** A short, polite reply the person may post to the other reviewer, in their voice, citing the rule or the code:
   *  always for disagree, and when the thread settles a decision not to fix. Shown for copying; PowerLoom posts nothing. */
  suggestedReply: string | null;
  /** Who started the thread and where it sits, as the review saw it, so the review page can say whose thread a suggested reply
   *  answers. Absent on notes stored before these were kept. */
  author?: string | null;
  filePath?: string | null;
  line?: number | null;
}
