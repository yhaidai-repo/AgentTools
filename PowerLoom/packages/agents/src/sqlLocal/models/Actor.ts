// Who a data access log row belongs to: the agent and its run. A chat has no run (null), so all chats of one agent are one actor.
export interface Actor {
  agentId: string;
  runId: number | null;
}
