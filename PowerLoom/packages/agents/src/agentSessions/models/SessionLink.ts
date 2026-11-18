// What makes a run an agent session: the run of the agent that asked, and for a later message the earlier turn whose conversation it continues.
export interface SessionLink {
  parentRunId: number;
  continues: { runId: number; conversationId: string } | null;
}
