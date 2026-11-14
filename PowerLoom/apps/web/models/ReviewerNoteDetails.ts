// How Better Review weighed one thread of another reviewer (code_review.details.reviewerNotes). The suggested reply is
// absent before replies were suggested; PowerLoom posts nothing, the person copies it. Author, file and line are absent before
// they were kept.
export interface ReviewerNoteDetails {
  threadId: number;
  verdict: "covered" | "missed" | "disagree" | "not_applicable";
  coveredBy: string | null;
  note: string;
  suggestedReply?: string | null;
  author?: string | null;
  filePath?: string | null;
  line?: number | null;
}
