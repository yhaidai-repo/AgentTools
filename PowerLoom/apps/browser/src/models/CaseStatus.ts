import type { Viewport } from "./Viewport";

// An open case as the service reports it.
export interface CaseStatus {
  owner: string;
  case: string;
  runId: number | null;
  startedAt: string;
  expiresAt: string;
  mcpSessionKnown: boolean;
  /** The page's size: the agent starts the video at it, so the page fills the frame. */
  viewport: Viewport;
}
