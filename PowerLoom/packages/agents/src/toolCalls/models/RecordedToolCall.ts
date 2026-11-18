// One tool call as PowerLoom stores it (PUT /api/agent-runs/{runId}/tool-calls): outcome only, no input.
export interface RecordedToolCall {
  tool: string;
  ok: boolean;
  durationMs: number;
  /** A failed call's error text, at most 300 characters; null for one that worked. */
  error: string | null;
  /** When the call was made, ISO 8601. */
  at: string;
}
