import type { Viewport } from "./Viewport";

// An open case: whose it is, its run, and when it closes by itself.
export interface CaseStatus {
  owner: string;
  case: string;
  runId: number | null;
  startedAt: string;
  expiresAt: string;
  /** The agent has talked to the case's MCP through the proxy (the service can then type and close gracefully). */
  mcpSessionKnown: boolean;
  /** The page's size: start the video at it, so the page fills the frame (KI-031). */
  viewport: Viewport;
}
