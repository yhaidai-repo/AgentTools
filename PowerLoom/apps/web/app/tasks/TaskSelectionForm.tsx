"use client";

import { TaskSelectionForm as SharedTaskSelectionForm } from "@powerloom/ui";
import type { ReactNode } from "react";
import { confirmDialog } from "@/lib/confirmDialog";
import { actOnSelected } from "./actions";

// The shared selection bar with this app's action and its own confirm window.
export function TaskSelectionForm({ children }: { children: ReactNode }) {
  return <SharedTaskSelectionForm action={actOnSelected} confirm={confirmDialog}>{children}</SharedTaskSelectionForm>;
}
