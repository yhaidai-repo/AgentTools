// One message of an agent session, as the run page lists it: the run that asked, the agent it went to, what it was told, the first line of the answer
// and the whole answer, the conversation it belongs to and what it cost.
export interface RunAgentSessionView {
  runId: number;
  /** The run that asked: its agent started or continued this session. */
  parentRunId: number;
  worker: string;
  /** The model the worker's run used; null while unknown. */
  model: string | null;
  /** The model as the catalog labels it (the id when the catalog doesn't list it); null while unknown. */
  modelLabel: string | null;
  startedAt: Date;
  /** When the worker's run ended; null while it works. */
  endedAt: Date | null;
  /** A message that continued the session's earlier conversation (send_to_agent) rather than started it. */
  isFollowUp: boolean;
  /** The message this one continued; null for a conversation's first message. */
  continuesRunId: number | null;
  /** The first message of this one's conversation among the asking run's sessions: the same for every message of a thread. */
  threadRootRunId: number;
  message: string;
  /** The first line of the worker's answer; null while it works or when it wrote none. */
  answer: string | null;
  /** The worker's whole answer as it wrote it; null while it works or when it wrote none. */
  fullAnswer: string | null;
  /** The answer's own status (complete, partial or blocked); null without an answer. */
  status: string | null;
  outcome: string;
  error: string | null;
  costUsd: number | null;
}
