import type { deleteSession, query } from "@anthropic-ai/claude-agent-sdk";

/** The Agent SDK calls a run makes; a test hands in its own. */
export interface ClaudeSdk {
  query: typeof query;
  deleteSession: typeof deleteSession;
}
