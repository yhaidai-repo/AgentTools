/** A reply to the sender of the mail a task came from; `runId` is the agent run that asks, if one does. */
export interface MailReplyRequest {
  taskId: string;
  text: string;
  actor: string;
  runId: number | null;
}
