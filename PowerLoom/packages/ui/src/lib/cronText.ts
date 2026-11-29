import type { CronTimeReading } from "../models/CronTimeReading";
import type { ReadCronTime } from "../models/ReadCronTime";
import { nextUtcTime } from "./localTime";

// A schedule's cron as people say it (user decision 2026-10-18): "*/5 * * * *" → "every 5 min", "0 */6 * * *" →
// "every 6 h", "30 7 * * *" → "daily at 07:30 UTC", "0 6 * * 1,4" → "Mon, Thu at 06:00 UTC". Anything else, a minute
// or hour out of range included, stays as written, labelled UTC.
const MINUTE = "([0-5]?\\d)";
const HOUR = "([01]?\\d|2[0-3])";

const PATTERNS: { pattern: RegExp; text: (match: RegExpExecArray, read: ReadCronTime) => string }[] = [
  { pattern: /^\* \* \* \* \*$/, text: () => "every minute" },
  { pattern: /^\*\/(\d+) \* \* \* \*$/, text: (match) => `every ${match[1]} min` },
  { pattern: /^0 \* \* \* \*$/, text: () => "every hour" },
  { pattern: /^0 \*\/(\d+) \* \* \*$/, text: (match) => `every ${match[1]} h` },
  { pattern: timedPattern("\\*"), text: (match, read) => `daily at ${readingOf(match, read).time}` },
  { pattern: timedPattern("1-5"), text: (match, read) => weekdaysText(readingOf(match, read)) },
  { pattern: timedPattern("([0-7](?:,[0-7])*)"), text: (match, read) => listedDaysText(match[3], readingOf(match, read)) },
];

const UTC = "UTC";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS = "1,2,3,4,5";
const DAYS_IN_WEEK = DAYS.length;

export function cronText(cron: string, read: ReadCronTime = utcReading, clock = UTC): string {
  const trimmed = cron.trim();

  const found = PATTERNS.map((entry) => ({ entry, match: entry.pattern.exec(trimmed) })).find((candidate) => candidate.match !== null);

  return found?.match ? found.entry.text(found.match, read) : `${trimmed} ${clock}`;
}

/** A cron kept in the time zone of its schedule, said on that zone's own clock: the viewer's clock plays no part. */
export function zonedCronText(cron: string, timeZone: string): string {
  const read = (hour: number, minute: number): CronTimeReading => ({ time: `${pad(hour)}:${pad(minute)} ${timeZone}`, dayShift: 0 });

  return cronText(cron, read, timeZone);
}

/** Reads a cron's times on the viewer's clock, each at its next occurrence after `now` (daylight saving follows it). */
export function localReading(now: Date, zoneNote = ""): ReadCronTime {
  return (hour, minute) => {
    const next = nextUtcTime(hour, minute, now);
    const clock = `${pad(next.getHours())}:${pad(next.getMinutes())}`;

    return { time: `${clock}${zoneNote}`, dayShift: next.getDay() - next.getUTCDay() };
  };
}

// A time of day on the given days of the week, every day of the month.
function timedPattern(weekdays: string): RegExp {
  return new RegExp(`^${MINUTE} ${HOUR} \\* \\* ${weekdays}$`);
}

function utcReading(hour: number, minute: number): CronTimeReading {
  return { time: `${pad(hour)}:${pad(minute)} UTC`, dayShift: 0 };
}

function readingOf(match: RegExpExecArray, read: ReadCronTime): CronTimeReading {
  return read(Number(match[2]), Number(match[1]));
}

function weekdaysText(reading: CronTimeReading): string {
  return reading.dayShift === 0 ? `weekdays at ${reading.time}` : listedDaysText(WEEKDAYS, reading);
}

function listedDaysText(days: string, reading: CronTimeReading): string {
  const names = shiftedDays(days, reading.dayShift).map((day) => DAYS[day]);

  return `${names.join(", ")} at ${reading.time}`;
}

// Each day once, in week order from Sunday: cron writes Sunday as 0 or 7, and a shift can pass the week's end.
function shiftedDays(days: string, shift: number): number[] {
  const shifted = new Set(days.split(",").map((day) => shiftedDay(Number(day), shift)));

  return [...shifted].sort((first, second) => first - second);
}

function shiftedDay(day: number, shift: number): number {
  return (day + shift + DAYS_IN_WEEK) % DAYS_IN_WEEK;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
