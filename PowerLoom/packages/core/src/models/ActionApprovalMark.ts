// What marks a question as a person's approval for one call of a user action that needs their yes, under
// `data.actionApproval`. Only PowerLoom's own code writes it (no agent tool takes data keys), and only a person answers it.
// An approval allows one call: the same code of the same action of the same vault with the same input, by the one who asked
// (a run's task, a chat session).
export interface ActionApprovalMark {
  action: string;
  vault: string;
  /** The action's build key when it was asked: a code change needs a new yes. */
  buildKey: string;
  /** The hash of the call's input as the action reads it (defaults filled in). */
  inputHash: string;
  /** Who asked, as the call's actor names them: `agent:<id>` or `chat:<client>`. */
  requester: string;
  /** The agent task whose run asked; absent for a chat. */
  taskId?: string;
  /** The MCP session that asked; absent for a run. */
  chatSessionId?: string;
  /** What the approved call is made with, so a later run can make the same call. */
  input: unknown;
}
