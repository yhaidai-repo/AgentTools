import { effectNameOf, type Action } from "@powerloom/core";

/** A read that needs no person's yes: the only user actions an agent session may call, whose answer is read-only work. */
export function readsWithoutAsking(action: Pick<Action<unknown, unknown>, "effect" | "needsPersonYes">): boolean {
  return effectNameOf(action) === "read" && !action.needsPersonYes;
}
