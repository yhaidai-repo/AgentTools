import { isScheduledDay, minutesOfRunDay, parseCronSchedule } from "./cronSpacing";
import type { CronSchedule } from "./models/CronSchedule";
import { zoneOffsetMs, zonedDateOf } from "./zonedClock";

const MS_PER_MINUTE = 60_000;
// A cron that runs on 29 February or a Friday the 13th may be a year or more away; the server's own look-ahead is a year too.
const HORIZON_DAYS = 366;

/** The next `count` times after `after` a cron runs, the cron read on the wall clock of `timeZone` as the server reads it (CronDue.NextAfter): empty when the cron or the zone can't be read, or it never runs within a year. */
export function nextRuns(cron: string, after: Date, timeZone: string, count: number): Date[] {
  const schedule = parseCronSchedule(cron);

  if (schedule === null || count < 1) {
    return [];
  }

  try {
    return collectRuns(schedule, after, timeZone, count);
  } catch (error) {
    if (error instanceof RangeError) {
      return [];
    }

    throw error;
  }
}

function collectRuns(schedule: CronSchedule, after: Date, timeZone: string, count: number): Date[] {
  const runs: number[] = [];
  const first = zonedDateOf(after, timeZone);
  const minutes = minutesOfRunDay(schedule);

  for (let offset = 0; offset <= HORIZON_DAYS && runs.length < count; offset += 1) {
    const day = new Date(Date.UTC(first.year, first.month - 1, first.day + offset));

    if (isScheduledDay(schedule, day)) {
      runs.push(...runsOfDay(day, minutes, timeZone, after.getTime()));
    }
  }

  return runs.sort((earlier, later) => earlier - later).slice(0, count).map((at) => new Date(at));
}

function runsOfDay(day: Date, minutes: number[], timeZone: string, afterMs: number): number[] {
  const wallMidnight = day.getTime();

  return minutes.map((minute) => instantOfWallClock(wallMidnight + minute * MS_PER_MINUTE, timeZone)).filter((at) => at > afterMs);
}

// The instant at which the zone's clock reads the wall time (given as if it were UTC): the zone's offset is read at the guess and again at
// the corrected guess, so a time around a clock change lands on the side the clock really has.
function instantOfWallClock(wallAsUtc: number, timeZone: string): number {
  const guess = wallAsUtc - zoneOffsetMs(new Date(wallAsUtc), timeZone);

  return wallAsUtc - zoneOffsetMs(new Date(guess), timeZone);
}

