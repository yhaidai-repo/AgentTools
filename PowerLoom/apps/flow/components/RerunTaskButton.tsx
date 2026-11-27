"use client";

import { RerunTaskButton as SharedRerunTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { rerunTaskServerAction } from "@/app/runs/actions";

// The shared Re-run button with Flow's action.
export function RerunTaskButton(props: TaskButtonProps) {
  return <SharedRerunTaskButton {...props} rerun={rerunTaskServerAction} />;
}
