import type { pullRequest } from "@powerloom/db";

// A pull request as the Reviews list reads it: without its description, which the review's own page shows.
export type ReviewListPullRequest = Omit<typeof pullRequest.$inferSelect, "descriptionMd">;
