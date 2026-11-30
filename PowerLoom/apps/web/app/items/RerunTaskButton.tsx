"use client";

import { RerunTaskButton as SharedRerunTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { rerunTaskServerAction } from "./actions";

// The shared Continue and Re-run buttons with this app's action.
export function RerunTaskButton(props: TaskButtonProps) {
  return <SharedRerunTaskButton {...props} rerun={rerunTaskServerAction} />;
}
