import type { PipelineStatus } from "@powerloom/core";

// The pipeline's statuses in groups that share a colour (user decision 2026-10-18): an agent at work cyan, the user's
// turn amber, development blue, done the OK colour, closed and stale quiet.
const STAGE_CLASSES: Record<PipelineStatus, string> = {
  new: "stage-new",
  "in-progress": "stage-progress",
  "waiting-human": "stage-human",
  "ready-for-dev": "stage-dev",
  development: "stage-dev",
  tested: "stage-done",
  "test-failed": "stage-human",
  done: "stage-done",
  stale: "stage-stale",
  closed: "stage-closed",
};

export function stageClass(status: PipelineStatus): string {
  return STAGE_CLASSES[status];
}

// ready-for-dev → Ready for dev.
export function stageLabel(status: string): string {
  const words = status.replaceAll("-", " ");

  return words.charAt(0).toUpperCase() + words.slice(1);
}
