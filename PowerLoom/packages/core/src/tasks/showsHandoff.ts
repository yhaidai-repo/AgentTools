import { handoffContextOf } from "../handoffs/handoffContextOf";
import { isHumanTaskData } from "../humanTasks";
import type { ItemDetail } from "../models/ItemDetail";

// A structured human task shows its fields, not its body, so a hand-off made before the package moved into the item's own
// `handoffContext` is read from the hand-off rows and shown with it; the other kinds (a question, a free-text task) showed the
// body with the package in it. An item with a `handoffContext` shows that, collapsed, as its Context part (ContextSection).
export function showsHandoff(item: ItemDetail["item"]): boolean {
  return item.kind === "human" && isHumanTaskData(item.data) && handoffContextOf(item.data) === null;
}
