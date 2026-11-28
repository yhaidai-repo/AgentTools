import type { ApprovalMode } from "./ApprovalMode";
import type { WorkScheduleItemChange } from "./WorkScheduleItemChange";
import type { WorkScheduleItemDates } from "./WorkScheduleItemDates";

/** A forecast or a save as its caller reads it: the dates and what differs, without the slots. */
export interface WorkScheduleAnswer {
  saved: boolean;
  /** Both 0: the saved schedule already is this one, and saving writes nothing. */
  slotsAdded: number;
  slotsRemoved: number;
  changedItems: WorkScheduleItemChange[];
  items: WorkScheduleItemDates[];
  /** The parallel agent runs planned with, and where that number came from: saved, runner or fallback. */
  lanes: number;
  capacitySource: string;
  /** Google's busy times and moved events: used, off (Calendar off or not allowed) or failed. */
  google: string;
  /** In an agent run: whether it saves at once (auto) or asks the user first (ask). */
  approval?: ApprovalMode;
  /** A save of a run that asks: the item that asks the user to apply it. Nothing is saved until they do. */
  proposal?: string;
}
