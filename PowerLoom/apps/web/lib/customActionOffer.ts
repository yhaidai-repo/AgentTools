// Who is offered a custom action, from what the action declares and how the toolset hands actions out: a read that needs no
// yes goes to every session; anything else goes to chats and to agent runs (not to the agent sessions inside a run), and
// asks a person first only when the action needs a person's yes.
export function offeredTo(effect: string, needsPersonYes: boolean): string {
  if (needsPersonYes) {
    return "Chats and agent runs. Each call waits for your yes: a chat asks you in the conversation, a run raises a question on its task.";
  }

  return effect === "read" ? "Chats, agent runs and agent sessions, with no yes asked." : "Chats and agent runs, with no yes asked.";
}
