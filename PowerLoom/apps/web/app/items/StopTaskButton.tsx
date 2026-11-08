"use client";

import { StopTaskButton as SharedStopTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { confirmDialog } from "@/lib/confirmDialog";
import { stopTaskAction } from "./actions";

// The shared Stop button with this app's action and its own confirm window.
export function StopTaskButton(props: TaskButtonProps) {
  return <SharedStopTaskButton {...props} stop={stopTaskAction} confirmStop={confirmStop} />;
}

function confirmStop(itemId: string): Promise<boolean> {
  return confirmDialog({ title: `Stop the run of ${itemId}?`, message: "It keeps what it has; Re-run continues from there.", confirmLabel: "Stop run", isDanger: true });
}
