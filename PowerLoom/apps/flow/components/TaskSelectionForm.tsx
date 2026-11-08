"use client";

import { TaskSelectionForm as SharedTaskSelectionForm } from "@powerloom/ui";
import type { ReactNode } from "react";
import { actOnSelected } from "@/app/tasks/actions";

// The shared selection bar with Flow's action (the browser's own confirm window).
export function TaskSelectionForm({ children }: { children: ReactNode }) {
  return <SharedTaskSelectionForm action={actOnSelected}>{children}</SharedTaskSelectionForm>;
}
