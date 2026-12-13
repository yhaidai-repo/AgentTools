import type { CronSchedule } from "./models/CronSchedule";

const FIELD_COUNT = 5;
const MS_PER_DAY = 86_400_000;
const MINUTES_PER_DAY = 1440;
// The server looks at the runs of the year after now (366 days), in UTC; this looks at the whole days of that year.
const HORIZON_DAYS = 366;
const NAMES_OF_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const NAMES_OF_WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const PART = /^(\*|\?|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/;

interface Field {
  min: number;
  max: number;
  /** What a name in the field stands for, from this value on. */
  names?: { list: readonly string[]; first: number };
}

const MINUTE: Field = { min: 0, max: 59 };
const HOUR: Field = { min: 0, max: 23 };
const DAY_OF_MONTH: Field = { min: 1, max: 31 };
const MONTH: Field = { min: 1, max: 12, names: { list: NAMES_OF_MONTHS, first: 1 } };
const DAY_OF_WEEK: Field = { min: 0, max: 7, names: { list: NAMES_OF_WEEKDAYS, first: 0 } };

/** The least minutes between two runs of a cron, found as the server finds it: by walking the occurrences of the year after `from` (UTC), a day
 *  matching only when its day of month, month and day of week all do. Infinity when fewer than two; null when the cron can't be read (the server judges those). */
export function minimumGapMinutes(cron: string, from: Date = new Date()): number | null {
  const schedule = parseCronSchedule(cron);

  return schedule === null ? null : leastGap(schedule, from);
}

/** The cron read into the values each field allows; null when it can't be read. */
export function parseCronSchedule(cron: string): CronSchedule | null {
  const fields = cron.trim().split(/\s+/);

  if (fields.length !== FIELD_COUNT) {
    return null;
  }

  const [minutes, hours, daysOfMonth, months, daysOfWeek] = [valuesOf(fields[0], MINUTE), valuesOf(fields[1], HOUR), valuesOf(fields[2], DAY_OF_MONTH), valuesOf(fields[3], MONTH), valuesOf(fields[4], DAY_OF_WEEK)];

  if (minutes === null || hours === null || daysOfMonth === null || months === null || daysOfWeek === null) {
    return null;
  }

  return { minutes, hours, daysOfMonth: new Set(daysOfMonth), months: new Set(months), daysOfWeek: new Set(daysOfWeek.map((day) => day % 7)) };
}

// Every run day has the same times, so the closest pair is two runs of one day, or the last run of a day and the first of the next run
// day. Walking every run of the year would cost milliseconds per schedule, on every render that puts one in words.
function leastGap(schedule: CronSchedule, from: Date): number {
  const days = runDaysOfYearAfter(schedule, from);
  const times = minutesOfRunDay(schedule);

  return days.length === 0 ? Infinity : Math.min(gapWithin(times), overnightGap(times, gapWithin(days)));
}

// The days (since 1970) the cron runs on, from the day of `from` to the end of the horizon.
function runDaysOfYearAfter(schedule: CronSchedule, from: Date): number[] {
  const first = Math.floor(from.getTime() / MS_PER_DAY);
  const days = Array.from({ length: HORIZON_DAYS + 1 }, (_, offset) => first + offset);

  return days.filter((day) => isScheduledDay(schedule, new Date(day * MS_PER_DAY)));
}

function overnightGap(times: number[], daysApart: number): number {
  return daysApart * MINUTES_PER_DAY + times[0] - times[times.length - 1];
}

// The least difference between neighbours of a sorted list; Infinity when it has fewer than two.
function gapWithin(sorted: number[]): number {
  return sorted.reduce((least, at, index) => (index === 0 ? least : Math.min(least, at - sorted[index - 1])), Infinity);
}

/** Whether a calendar day is one the cron runs on: its day of month, month and day of week all match. The date is read in UTC, so a caller passes the day as a UTC date. */
export function isScheduledDay(schedule: CronSchedule, date: Date): boolean {
  return schedule.daysOfMonth.has(date.getUTCDate()) && schedule.months.has(date.getUTCMonth() + 1) && schedule.daysOfWeek.has(date.getUTCDay());
}

/** The minutes after midnight the cron runs at on a day it runs on, in order. */
export function minutesOfRunDay(schedule: CronSchedule): number[] {
  return schedule.hours.flatMap((hour) => schedule.minutes.map((minute) => hour * 60 + minute));
}

// A field's values, sorted: `*`, `?`, `a`, `a-b`, `*/n`, `a/n`, `a-b/n` and lists of them (names for months and weekdays); null for anything else or a value out of range.
function valuesOf(text: string, field: Field): number[] | null {
  const parts = text.split(",").map((part) => partValuesOf(part, field));

  return parts.some((part) => part === null) ? null : [...new Set(parts.flat() as number[])].sort((first, second) => first - second);
}

function partValuesOf(part: string, field: Field): number[] | null {
  const match = PART.exec(part);

  if (match === null) {
    return null;
  }

  const step = match[2] === undefined ? 1 : Number(match[2]);
  const range = rangeOf(match[1], match[2] !== undefined, field);

  if (range === null || step < 1 || range[0] < field.min || range[1] > field.max || range[0] > range[1]) {
    return null;
  }

  return Array.from({ length: Math.floor((range[1] - range[0]) / step) + 1 }, (_, index) => range[0] + index * step);
}

// `*` and `?` are the whole field (a weekday's 7 is Sunday again, so `*` stops at 6); `a/n` runs from a to the end of the field; a plain `a` is that one value.
function rangeOf(text: string, isStepped: boolean, field: Field): [number, number] | null {
  if (text === "*" || text === "?") {
    return [field.min, field === DAY_OF_WEEK ? 6 : field.max];
  }

  const ends = text.split("-").map((end) => valueOf(end, field));

  if (ends.some((end) => end === null)) {
    return null;
  }

  const [from, to] = ends as number[];

  return [from, to ?? (isStepped ? field.max : from)];
}

function valueOf(text: string, field: Field): number | null {
  if (/^\d+$/.test(text)) {
    return Number(text);
  }

  const index = field.names?.list.indexOf(text.toUpperCase()) ?? -1;

  return index < 0 || field.names === undefined ? null : index + field.names.first;
}
