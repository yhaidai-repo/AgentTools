"use client";

import { StopTaskButton as SharedStopTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { stopTaskServerAction } from "@/app/runs/actions";

// The shared Stop button with Flow's action (PowerLoom's confirm window).
export function StopTaskButton(props: TaskButtonProps) {
  return <SharedStopTaskButton {...props} stop={stopTaskServerAction} />;
}
