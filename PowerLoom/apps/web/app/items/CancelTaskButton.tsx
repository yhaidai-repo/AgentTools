"use client";

import { CancelTaskButton as SharedCancelTaskButton, type TaskButtonProps } from "@powerloom/ui";
import { confirmDialog, noticeDialog } from "@/lib/confirmDialog";
import { cancelTaskAction } from "./actions";

// The shared Cancel entry of the header's ⋯ menu with this app's action and its own windows.
export function CancelTaskButton(props: TaskButtonProps) {
  return <SharedCancelTaskButton {...props} cancel={cancelTaskAction} confirm={confirmDialog} notice={noticeDialog} />;
}
