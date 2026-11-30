import type { ZonedDate } from "./models/ZonedDate";
import { zonedDateOf } from "./zonedClock";
import { YOUR_TIME } from "./zoneLabels";

const MS_PER_DAY = 86_400_000;
const DAYS_IN_WEEK = 7;

/** The runs of a schedule as a person reads them on their own clock: "Next: Tue 13:00, 17:00, 21:00 (your time)". Runs of one day share its name; a day a week or more away carries its date. Empty text for no runs. */
export function nextRunsText(runs: readonly Date[], viewerZone: string, now: Date): string {
  if (runs.length === 0) {
    return "";
  }

  const days = groupByDay(runs, viewerZone);
  const text = days.map((day) => `${dayLabel(day.moment, viewerZone, now)} ${day.times.join(", ")}`).join(" · ");

  return `Next: ${text} ${YOUR_TIME}`;
}

interface RunDay {
  key: string;
  moment: Date;
  times: string[];
}

function groupByDay(runs: readonly Date[], zone: string): RunDay[] {
  const days: RunDay[] = [];

  for (const run of runs) {
    const key = dayKey(run, zone);
    const last = days[days.length - 1];

    if (last?.key === key) {
      last.times.push(clockOf(run, zone));
    } else {
      days.push({ key, moment: run, times: [clockOf(run, zone)] });
    }
  }

  return days;
}

function dayKey(moment: Date, zone: string): string {
  const { year, month, day } = zonedDateOf(moment, zone);

  return `${year}-${month}-${day}`;
}

function clockOf(moment: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(moment);
}

function dayLabel(moment: Date, zone: string, now: Date): string {
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short" }).format(moment);

  return isWithinAWeek(moment, now, zone) ? weekday : `${weekday} ${new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" }).format(moment)}`;
}

function isWithinAWeek(moment: Date, now: Date, zone: string): boolean {
  return daysBetween(zonedDateOf(now, zone), zonedDateOf(moment, zone)) < DAYS_IN_WEEK;
}

function daysBetween(from: ZonedDate, to: ZonedDate): number {
  return Math.round((Date.UTC(to.year, to.month - 1, to.day) - Date.UTC(from.year, from.month - 1, from.day)) / MS_PER_DAY);
}
