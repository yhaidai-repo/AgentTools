import { z } from "zod";
import type { Action } from "../models/Action";
import { sendOrProposeMailReply } from "./sendOrProposeMailReply";

// The API's limit (MailReplies.TextMax).
const TEXT_MAX = 4000;

const textInput = z.string().trim().min(1).max(TEXT_MAX).describe(`The reply as plain text, at most ${TEXT_MAX} characters`);

const chatInput = z.object({
  taskId: z.string().trim().min(1).describe("The task a New mail flow made for the mail to answer"),
  text: textInput,
});

// A run answers the mail of its own task, so it names none.
const runInput = z.object({ text: textInput });

// Destructive: a sent mail can't be taken back. A run needs no yes here: its approval says whether it sends or proposes.
export const replyToMailAction: Action<{ taskId?: string; text: string }, { text: string }> = {
  name: "mail.reply",
  effect: "destructive",
  needsPersonYesOutsideRuns: true,
  description: "Reply by mail to the sender of the mail a task came from, from the mailbox that received it. Only a trusted address gets the mail, a mail takes one reply, and a sent mail can't be taken back. Show the user the whole reply first; PowerLoom asks the user for their yes before it sends.",
  input: chatInput,
  inRun: {
    description: "Reply by mail to the sender of your task's mail, from the mailbox that received it. Only a trusted address gets the mail, and a mail takes one reply. When your task's approval is ask, nothing is sent: the user gets a task to edit and send your reply, in place of an earlier one still open, and you carry on without waiting for it.",
    input: runInput,
  },
  async run(context, input) {
    const taskId = input.taskId ?? context.callingRun!.task.id;

    return sendOrProposeMailReply(context, { taskId, text: input.text, actor: context.actor, runId: context.run?.runId ?? null });
  },
};
