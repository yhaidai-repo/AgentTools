"use client";

import { RerunTaskButton as SharedRerunTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { rerunTaskServerAction } from "./actions";

// The shared Re-run button with this app's action.
export function RerunTaskButton(props: TaskButtonProps) {
  return <SharedRerunTaskButton {...props} rerun={rerunTaskServerAction} />;
}
