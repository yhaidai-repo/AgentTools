/** Who asks a person's yes: an agent task's run (`taskId`) or a chat session (`chatSessionId`), in the action's vault. */
export interface ApprovalRequester {
  actor: string;
  vault: string;
  taskId?: string;
  chatSessionId?: string;
}
