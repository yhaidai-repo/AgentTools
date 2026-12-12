import type { codeReview } from "@powerloom/db";

// A review as the Reviews list reads it: without its summary, details and seen comments, which the review's own page shows.
export type ReviewListReview = Omit<typeof codeReview.$inferSelect, "summaryMd" | "details" | "seenComments">;
