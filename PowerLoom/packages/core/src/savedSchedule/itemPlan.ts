import { scheduleSlot, type PowerLoomDb } from "@powerloom/db";
import { eq, type SQL } from "drizzle-orm";
import type { ItemPlan } from "../models/ItemPlan";
import { readPlannedDates } from "./plannedDates";
import { readScheduleDeadline } from "./scheduleDeadline";

// A PBI's planned dates in the saved schedule; null while the schedule holds no time for it.
export function readPbiPlan(db: PowerLoomDb, vault: string, pbiId: number): Promise<ItemPlan | null> {
  return readItemPlan(db, vault, eq(scheduleSlot.pbiId, pbiId));
}

// The same for a task without a PBI; a PBI's tasks are planned as their PBI.
export function readTaskPlan(db: PowerLoomDb, vault: string, taskId: string): Promise<ItemPlan | null> {
  return readItemPlan(db, vault, eq(scheduleSlot.taskId, taskId));
}

async function readItemPlan(db: PowerLoomDb, vault: string, itemSlots: SQL): Promise<ItemPlan | null> {
  const deadline = await readScheduleDeadline(db, vault);
  const dates = await readPlannedDates(db, itemSlots, deadline);

  return dates ? { timeZone: deadline.timeZone, dates } : null;
}
