import { scheduleSlot, workItem, type PowerLoomDb } from "@powerloom/db";
import { eq, sql, type SQL } from "drizzle-orm";
import { ESTIMATE_STAGES } from "../estimates/estimateStages";
import type { PlannedDates } from "../models/PlannedDates";
import type { ScheduleDeadline } from "../models/ScheduleDeadline";
import { zonedDay } from "./zonedDay";

const STAGE_ORDER = sql.raw(`array[${ESTIMATE_STAGES.map((stage) => `'${stage}'`).join(", ")}]`);

// The planned dates of the one item whose slots match; null when none does. They follow PowerLoom's own rules
// (ItemDatesRules): implementation starts with the implement stage, or with the first stage left when it has no
// implement slot; the result is there when the last slot ends.
export async function readPlannedDates(db: PowerLoomDb, itemSlots: SQL, deadline: ScheduleDeadline): Promise<PlannedDates | null> {
  const ranked = rankedSlots(db, itemSlots);
  const [row] = await db
    .with(ranked)
    .select({
      iterationPath: ranked.iterationPath,
      implementationStart: sql`min(${ranked.startsAt}) filter (where ${ranked.stageRank} = 1)`.mapWith(scheduleSlot.startsAt),
      result: sql`max(${ranked.endsAt})`.mapWith(scheduleSlot.endsAt),
      boundImplementationStart: sql`min(${ranked.boundStartsAt}) filter (where ${ranked.stageRank} = 1)`.mapWith(scheduleSlot.boundStartsAt),
      boundResult: sql`max(${ranked.boundEndsAt})`.mapWith(scheduleSlot.boundEndsAt),
    })
    .from(ranked)
    .groupBy(ranked.iterationPath);

  if (!row) {
    return null;
  }

  const { iterationPath, ...dates } = row;

  return { ...dates, late: isLate(iterationPath, dates.result, deadline) };
}

// The item's slots, each stage ranked: rank 1 is where implementation starts.
function rankedSlots(db: PowerLoomDb, itemSlots: SQL) {
  return db.$with("ranked_slot").as(
    db
      .select({
        iterationPath: workItem.iterationPath,
        startsAt: scheduleSlot.startsAt,
        endsAt: scheduleSlot.endsAt,
        boundStartsAt: scheduleSlot.boundStartsAt,
        boundEndsAt: scheduleSlot.boundEndsAt,
        stageRank: sql<number>`dense_rank() over (order by ${scheduleSlot.stage} <> 'implement', array_position(${STAGE_ORDER}, ${scheduleSlot.stage}))`.as("stage_rank"),
      })
      .from(scheduleSlot)
      .leftJoin(workItem, eq(workItem.adoId, scheduleSlot.pbiId))
      .where(itemSlots),
  );
}

// Only a PBI of the current sprint can be late: nothing else was promised for its finish.
function isLate(iterationPath: string | null, result: Date, deadline: ScheduleDeadline): boolean {
  if (deadline.sprintFinish === null || iterationPath === null || iterationPath !== deadline.sprintPath) {
    return false;
  }

  return zonedDay(result, deadline.timeZone) > deadline.sprintFinish;
}
