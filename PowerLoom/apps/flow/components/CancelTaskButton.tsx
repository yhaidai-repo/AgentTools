"use client";

import { CancelTaskButton as SharedCancelTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { cancelTaskAction } from "@/app/tasks/actions";

// The shared Cancel entry of the header's ⋯ menu with Flow's action (the browser's own windows).
export function CancelTaskButton(props: TaskButtonProps) {
  return <SharedCancelTaskButton {...props} cancel={cancelTaskAction} />;
}
