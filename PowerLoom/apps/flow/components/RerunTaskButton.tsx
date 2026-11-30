"use client";

import { RerunTaskButton as SharedRerunTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { rerunTaskServerAction } from "@/app/runs/actions";

// The shared Continue and Re-run buttons with Flow's action.
export function RerunTaskButton(props: TaskButtonProps) {
  return <SharedRerunTaskButton {...props} rerun={rerunTaskServerAction} />;
}
