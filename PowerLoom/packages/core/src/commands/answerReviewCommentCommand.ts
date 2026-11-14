import { z } from "zod";
import type { Command } from "../models/Command";

export const answerReviewCommentCommand: Command<{ commentId: string; answer: string | null }, { prId: number; answered: boolean }> = {
  name: "review.answerComment",
  description: "Answer a code-review comment (the agent's next run on the PR reads it); an empty answer takes it back. The answer is the user's, as on the review page: propose one, then call with what they confirmed.",
  input: z.object({
    commentId: z.string().min(1).describe("The comment's id, as the review shows it"),
    answer: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The answer; empty takes a given answer back"),
  }),
  async run(context, input) {
    return context.powerloom.answerReviewComment(input.commentId, input.answer);
  },
};
