// One message of an agent session, as the run page lists it: the agent it went to, what it was told, the first line of the answer and what it cost.
export interface RunAgentSessionView {
  runId: number;
  worker: string;
  /** A message that continued the session's earlier conversation (send_to_agent) rather than started it. */
  isFollowUp: boolean;
  message: string;
  /** The first line of the worker's answer; null while it works or when it wrote none. */
  answer: string | null;
  /** The answer's own status (complete, partial or blocked); null without an answer. */
  status: string | null;
  outcome: string;
  error: string | null;
  costUsd: number | null;
}
