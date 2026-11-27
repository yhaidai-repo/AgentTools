"use client";

import { StopTaskButton as SharedStopTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { stopTaskServerAction } from "./actions";

// The shared Stop button with this app's action (PowerLoom's confirm window, as in Flow).
export function StopTaskButton(props: TaskButtonProps) {
  return <SharedStopTaskButton {...props} stop={stopTaskServerAction} />;
}
