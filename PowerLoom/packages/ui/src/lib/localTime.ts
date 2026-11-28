import type { TimeStyle } from "../models/TimeStyle";
import { plannedTime } from "../schedule/plannedTime";

const DAY_MS = 86_400_000;
const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

const BROWSER_TEXTS: Record<TimeStyle, (moment: Date) => string> = {
  "date-time": (moment) => moment.toLocaleString(),
  time: (moment) => moment.toLocaleTimeString(),
  clock: (moment) => moment.toLocaleTimeString([], CLOCK),
  planned: (moment) => plannedTime(moment),
};

const UTC_TEXTS: Record<TimeStyle, (moment: Date) => string> = {
  "date-time": (moment) => `${moment.toISOString().slice(0, 16).replace("T", " ")} UTC`,
  time: (moment) => `${moment.toISOString().slice(11, 19)} UTC`,
  clock: (moment) => `${moment.toISOString().slice(11, 16)} UTC`,
  planned: (moment) => `${plannedTime(moment, "UTC")} UTC`,
};

// The server (a container in UTC) can't know the viewer's zone: until the page runs in the browser a time reads in UTC, labelled.
export function timeText(moment: Date, style: TimeStyle, isInBrowser: boolean): string {
  const texts = isInBrowser ? BROWSER_TEXTS : UTC_TEXTS;

  return texts[style](moment);
}

/** The next moment after `after` at which a UTC clock reads `hour`:`minute`. */
export function nextUtcTime(hour: number, minute: number, after: Date): Date {
  const sameDay = Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), hour, minute);

  return new Date(sameDay > after.getTime() ? sameDay : sameDay + DAY_MS);
}
