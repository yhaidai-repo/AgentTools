"use client";

import { DeleteItemButton as SharedDeleteItemButton, type TaskButtonProps } from "@powerloom/ui";
import { confirmDialog, noticeDialog } from "@/lib/confirmDialog";
import { deleteItemAction } from "./actions";

// The shared Delete entry of the header's ⋯ menu with this app's action and its own windows.
export function DeleteItemButton(props: TaskButtonProps) {
  return <SharedDeleteItemButton {...props} remove={deleteItemAction} confirm={confirmDialog} notice={noticeDialog} inMenu />;
}
