import type { PowerLoomDb } from "@powerloom/db";
import { readCurrentSprint, readCurrentSprintDates } from "../currentSprint";
import type { ScheduleDeadline } from "../models/ScheduleDeadline";
import { readWorkHours } from "../workHours";

export async function readScheduleDeadline(db: PowerLoomDb, vault: string): Promise<ScheduleDeadline> {
  const [hours, sprintPath, sprintDates] = await Promise.all([readWorkHours(db, vault), readCurrentSprint(db, vault), readCurrentSprintDates(db, vault)]);

  return { sprintPath, sprintFinish: sprintDates?.finish ?? null, timeZone: hours.timeZone };
}
