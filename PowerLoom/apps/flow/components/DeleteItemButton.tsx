"use client";

import { DeleteItemButton as SharedDeleteItemButton, type TaskButtonProps } from "@powerloom/ui";
import { deleteItemServerAction } from "@/app/tasks/actions";

// The shared Delete entry of the header's ⋯ menu with Flow's action (PowerLoom's confirm and notice windows).
export function DeleteItemButton(props: TaskButtonProps) {
  return <SharedDeleteItemButton {...props} remove={deleteItemServerAction} inMenu />;
}
