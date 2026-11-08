import { isHumanTaskData } from "../humanTasks";
import type { ItemDetail } from "../models/ItemDetail";

// A structured human task shows its fields, not its body, which is where a hand-off's package is written; the other
// kinds (a question, a free-text task) show the body with the package in it.
export function showsHandoff(item: ItemDetail["item"]): boolean {
  return item.kind === "human" && isHumanTaskData(item.data);
}
