"use client";

import { confirmDialog, DeleteItemButton as SharedDeleteItemButton, noticeDialog, type TaskButtonProps } from "@powerloom/ui";
import { deleteItemServerAction } from "./actions";

// The shared Delete entry of the header's ⋯ menu with this app's action and its own windows.
export function DeleteItemButton(props: TaskButtonProps) {
  return <SharedDeleteItemButton {...props} remove={deleteItemServerAction} confirm={confirmDialog} notice={noticeDialog} inMenu />;
}
