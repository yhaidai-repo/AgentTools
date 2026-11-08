"use client";

import { StopTaskButton as SharedStopTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { stopTaskAction } from "@/app/runs/actions";

// The shared Stop button with Flow's action (the browser's own confirm window).
export function StopTaskButton(props: TaskButtonProps) {
  return <SharedStopTaskButton {...props} stop={stopTaskAction} />;
}
