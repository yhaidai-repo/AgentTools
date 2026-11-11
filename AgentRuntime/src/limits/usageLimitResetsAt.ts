import type { CalendarDay } from "../models/CalendarDay";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const UNIT_MS: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1_000, ms: 1 };
const DAY_MS = 86_400_000;
// A month and day without a year that has passed means next year's only when next year's is about as near as a month and day can be.
const NEXT_YEAR_WITHIN_MS = 31 * DAY_MS;

const UNIT = "(?:milliseconds?|ms|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])";
const ZONE = String.raw`(?:Z|UTC|GMT|[+-]\d{2}:?\d{2}|[A-Za-z_]+(?:\/[A-Za-z_+-]+)+)`;
const EPOCH = /limit reached\|(\d{9,13})\b/i;
const DATE_TIME = new RegExp(String.raw`(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:\s*\(?(${ZONE})\)?(?![A-Za-z]))?`);
const RELATIVE = new RegExp(String.raw`(?:try again|retry|resets?|available)\s+(?:in|after)\s+((?:\d+(?:\.\d+)?\s*${UNIT}(?:\s|,|and)*)+)`, "i");
const RETRY_AFTER = /retry-after:?\s*(\d+)\b/i;
const CLOCK = new RegExp(
  String.raw`(?:try again at|resets?(?: at)?)\s+(?:(?:[a-z]+day,?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(?:(\d{4}),?\s+)?(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m)?\.?(?:\s*\(([^)]+)\))?`,
  "i",
);

// When the limit an error text names ends, if it names a time: an epoch (`usage limit reached|1760000000`), a date and time
// ("2026-08-08 00:00 UTC", ISO), a wait ("try again in 3 days 2 hours 5 minutes", "retry after 20 seconds") or a clock time
// ("try again at 3:45 PM", "resets 15:30", "resets Nov 14th 3:45 PM (UTC)"). A time without a zone is in the runner's own
// zone, the one the provider's CLI printed it in. Null when the text names none, or none that is in the future.
export function usageLimitResetsAt(message: string, now = new Date()): Date | null {
  for (const read of [fromEpoch, fromDateTime, fromWait, fromClock]) {
    const found = read(message, now);

    if (found && found.getTime() > now.getTime()) {
      return found;
    }
  }

  return null;
}

function fromEpoch(message: string): Date | null {
  const digits = EPOCH.exec(message)?.[1];

  return digits ? new Date(digits.length > 10 ? Number(digits) : Number(digits) * 1000) : null;
}

function fromDateTime(message: string): Date | null {
  const match = DATE_TIME.exec(message);

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute, second, zone] = match;

  return instant({ year: Number(year), month: Number(month) - 1, day: Number(day) }, Number(hour), Number(minute), Number(second ?? 0), zone);
}

function fromWait(message: string, now: Date): Date | null {
  const wait = RELATIVE.exec(message)?.[1];
  const ms = wait ? waitMs(wait) : (Number(RETRY_AFTER.exec(message)?.[1]) || 0) * 1000;

  return ms > 0 ? new Date(now.getTime() + ms) : null;
}

function waitMs(wait: string): number {
  return [...wait.matchAll(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*(${UNIT})`, "gi"))]
    .reduce((total, [, amount, unit]) => total + Number(amount) * UNIT_MS[unitKey(unit)], 0);
}

function unitKey(unit: string): string {
  const lower = unit.toLowerCase();

  return lower === "ms" || lower.startsWith("milli") ? "ms" : lower[0];
}

function fromClock(message: string, now: Date): Date | null {
  const match = CLOCK.exec(message);

  if (!match) {
    return null;
  }

  const [, monthName, day, year, hour, minute, meridiem, zone] = match;
  const hours = hoursOf(Number(hour), meridiem);
  const today = todayIn(now, zone);
  const month = monthName ? MONTHS.indexOf(monthName.slice(0, 3).toLowerCase()) : today?.month ?? -1;
  const isClock = meridiem !== undefined || minute !== undefined;

  if (!isClock || !today || month < 0 || hours === null) {
    return null;
  }

  const date = { year: year ? Number(year) : today.year, month, day: day ? Number(day) : today.day };
  const found = instant(date, hours, Number(minute ?? 0), 0, zone);

  return found && found.getTime() <= now.getTime() ? nextOccurrence(found, date, hours, Number(minute ?? 0), zone, { hasMonth: Boolean(monthName), hasYear: Boolean(year) }, now) : found;
}

// A clock time without a date is the next time the clock shows it. A month and day without a year that is just past is
// "now" (the reset has happened, nothing to wait for); one far past, e.g. January 2 seen in December, is next year's.
function nextOccurrence(passed: Date, date: CalendarDay, hours: number, minutes: number, zone: string | undefined, given: { hasMonth: boolean; hasYear: boolean }, now: Date): Date | null {
  if (given.hasYear) {
    return null;
  }

  if (!given.hasMonth) {
    return instant({ ...date, day: date.day + 1 }, hours, minutes, 0, zone);
  }

  const nextYear = instant({ ...date, year: date.year + 1 }, hours, minutes, 0, zone);
  const isJustPassed = now.getTime() - passed.getTime() <= DAY_MS;

  return !isJustPassed && nextYear && nextYear.getTime() - now.getTime() <= NEXT_YEAR_WITHIN_MS ? nextYear : null;
}

function hoursOf(hour: number, meridiem: string | undefined): number | null {
  if (meridiem) {
    return hour >= 1 && hour <= 12 ? (hour % 12) + (meridiem.toLowerCase().startsWith("p") ? 12 : 0) : null;
  }

  return hour <= 23 ? hour : null;
}

// A date and time in a zone: UTC, an offset, an IANA name, or the runner's own zone without one; null for a name the runtime doesn't know.
function instant(day: CalendarDay, hours: number, minutes: number, seconds: number, zone: string | undefined): Date | null {
  if (!zone) {
    return new Date(day.year, day.month, day.day, hours, minutes, seconds);
  }

  const wall = Date.UTC(day.year, day.month, day.day, hours, minutes, seconds);
  const offset = zoneOffsetMs(wall, zone);

  return offset === null ? null : new Date(wall - offset);
}

// How far the zone's wall clock is ahead of UTC at that wall time, in ms.
function zoneOffsetMs(wall: number, zone: string): number | null {
  if (/^(?:z|utc|gmt)$/i.test(zone)) {
    return 0;
  }

  const offset = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);

  if (offset) {
    return (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60_000;
  }

  const parts = zoneParts(new Date(wall), zone);

  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute) - Math.floor(wall / 60_000) * 60_000 : null;
}

function todayIn(now: Date, zone: string | undefined): CalendarDay | null {
  if (!zone) {
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }

  const shifted = zoneOffsetMs(now.getTime(), zone);

  if (shifted === null) {
    return null;
  }

  const local = new Date(now.getTime() + shifted);

  return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate() };
}

function zoneParts(instantAt: Date, zone: string): Record<"year" | "month" | "day" | "hour" | "minute", number> | null {
  try {
    const format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    const parts = Object.fromEntries(format.formatToParts(instantAt).map((part) => [part.type, Number(part.value)]));

    return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
  } catch {
    return null;
  }
}
