import { flowMarkersOf, requirePbiId } from "@powerloom/core";
import type { ItemRow } from "../models/ItemRow";
import type { RefinementTask } from "./models/RefinementTask";

/** The run's own task as its refinement outputs need it: its data carries the model, which the follow-up takes (KI-063). */
export function refinementTaskOf(task: ItemRow): RefinementTask & { vault: string } {
  return { id: task.id, pbiId: requirePbiId(task), vault: task.vault, data: task.data, flow: flowMarkersOf(task) };
}
