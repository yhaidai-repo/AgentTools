import type { RunLimits } from "@agenttools/runtime";

// How a worker's run differs from a task run when its tools and prompt are prepared (see prepare in runGenericTask).
export interface SessionPreparation {
  firstMessage: string;
  limits: RunLimits;
  budgetUsd: number;
  /** Added to the worker's instructions. */
  promptSection: string;
}
