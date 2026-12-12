import type { ItemListRow } from "@powerloom/ui";
import type { ExecutionView } from "./views";

// A question or a human task is assigned to "human" (core's isHumanWork).
const HUMAN = "human";

/** The items a running execution waits on you for (core's attention.waitingFor), as rows of the shared item list; none once it has ended. */
export function waitingRowsOf(view: Pick<ExecutionView, "status" | "attention">): ItemListRow[] {
  if (view.status !== "running") {
    return [];
  }

  return (view.attention.waitingFor ?? []).map((item) => ({ ...item, assignee: HUMAN, heldBy: [], data: null }));
}

/** The execution's open fact proposals, as rows of the shared item list: they need your answer and block nothing. */
export function factRowsOf(view: Pick<ExecutionView, "factsToConfirm">): ItemListRow[] {
  return (view.factsToConfirm ?? []).map((item) => ({ ...item, assignee: HUMAN, heldBy: [], data: null }));
}
