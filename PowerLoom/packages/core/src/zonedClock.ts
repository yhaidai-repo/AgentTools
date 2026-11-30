import type { ZonedDate } from "./models/ZonedDate";

const MS_PER_MINUTE = 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** What a moment's calendar day is on a time zone's wall clock. Throws a RangeError for a zone the runtime doesn't know. */
export function zonedDateOf(moment: Date, timeZone: string): ZonedDate {
  const parts = clockPartsOf(moment, timeZone);

  return { year: parts.year, month: parts.month, day: parts.day };
}

/** How far the zone's wall clock is ahead of UTC at a moment, in milliseconds (daylight saving included). Throws a RangeError for an unknown zone. */
export function zoneOffsetMs(moment: Date, timeZone: string): number {
  const parts = clockPartsOf(moment, timeZone);
  const wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);

  return wallAsUtc - Math.floor(moment.getTime() / MS_PER_MINUTE) * MS_PER_MINUTE;
}

function clockPartsOf(moment: Date, timeZone: string): Record<"year" | "month" | "day" | "hour" | "minute", number> {
  const read = Object.fromEntries(formatterOf(timeZone).formatToParts(moment).map((part) => [part.type, part.value]));

  return { year: Number(read.year), month: Number(read.month), day: Number(read.day), hour: Number(read.hour) % 24, minute: Number(read.minute) };
}

function formatterOf(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);

  if (known) {
    return known;
  }

  const created = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });

  formatters.set(timeZone, created);

  return created;
}
