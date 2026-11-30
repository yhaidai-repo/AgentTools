import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { minimumGapMinutes } from "./cronSpacing";
import { zoneLabel } from "./zoneLabels";

export type ScheduleRepeat = "daily" | "weekdays" | "weekly" | "hours" | "custom";

/** The schedule line as the menu edits it: one of the presets, or a raw cron (`custom`). */
export interface ScheduleForm {
  repeat: ScheduleRepeat;
  /** HH:MM, for daily, weekdays and weekly; for hours the time of the first run of the day. */
  time: string;
  /** 0 (Sunday) to 6, for weekly. */
  day: number;
  /** For hours: a step that divides the day evenly, so the runs keep their rhythm across midnight when they start at 00:00. */
  hours: number;
  cron: string;
}

export const REPEAT_LABELS: Record<ScheduleRepeat, string> = { daily: "Every day", weekdays: "Weekdays", weekly: "Every week", hours: "Every N hours", custom: "Custom" };

export const REPEATS: readonly ScheduleRepeat[] = ["daily", "weekdays", "weekly", "hours", "custom"];

export const HOUR_STEPS: readonly number[] = [1, 2, 3, 4, 6, 8, 12];

export const DAY_NAMES: readonly string[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const DEFAULT_CRON = "0 9 * * *";

const DEFAULT_TIME = "09:00";
const MIDNIGHT = "00:00";
const TIME_CRON = /^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|[0-7])$/;
const HOURS_CRON = /^(\d{1,2}) (\*|\d{1,2})\/(\d{1,2}) \* \* \*$/;
const FIELD_COUNT = 5;
const MINIMUM_GAP_MINUTES = 15;
const EVERY_N_MINUTES_CRON = /^\*\/(\d{1,2}) \* \* \* \*$/;
const HOURLY_CRON = /^(\d{1,2}) \* \* \* \*$/;
const MONTHLY_CRON = /^(\d{1,2}) (\d{1,2}) (\d{1,2}) \* \*$/;
const LISTED_DAYS_CRON = /^(\d{1,2}) (\d{1,2}) \* \* ([0-7](?:,[0-7])*)$/;
const CUSTOM_SUMMARY = "Custom schedule";
const NAMES_A_TIME = /\d{2}:\d{2}|Every (?:\d+ )?hours?$/;

/** The cron a form stands for, read on the wall clock of the schedule's time zone. */
export function cronOf(form: ScheduleForm): string {
  const [hour, minute] = timeParts(form.time);

  switch (form.repeat) {
    case "daily":
      return `${minute} ${hour} * * *`;
    case "weekdays":
      return `${minute} ${hour} * * 1-5`;
    case "weekly":
      return `${minute} ${hour} * * ${form.day}`;
    case "hours":
      return `${minute} ${hour === 0 ? "*" : hour}/${form.hours} * * *`;
    default:
      return form.cron;
  }
}

/** The form a cron is shown as: a preset when the cron is exactly one, else Custom with the cron itself. */
export function formOf(cron: string): ScheduleForm {
  const text = cron.trim();

  return presetFormOf(text) ?? { ...baseForm(), repeat: "custom", cron };
}

/** "Weekdays at 09:00", "Every 6 hours from 09:30", a custom cron in words where they can say it, else "Custom schedule" (its cron is `customCronNote`). */
export function scheduleSummary(cron: string): string {
  const form = formOf(cron);

  switch (form.repeat) {
    case "daily":
      return `Every day at ${form.time}`;
    case "weekdays":
      return `Weekdays at ${form.time}`;
    case "weekly":
      return `Every ${DAY_NAMES[form.day]} at ${form.time}`;
    case "hours":
      return `${form.hours === 1 ? "Every hour" : `Every ${form.hours} hours`}${form.time === MIDNIGHT ? "" : ` from ${form.time}`}`;
    default:
      return customSummaryOf(form.cron.trim());
  }
}

/** The cron itself, for a custom schedule the summary could not put in words; null for any other. */
export function customCronNote(cron: string): string | null {
  const form = formOf(cron);

  return form.repeat === "custom" && customWordsOf(cron.trim()) === null ? cron.trim() : null;
}

/** What is wrong with a schedule's cron before the server would refuse it: not five fields, or runs closer than the least gap (every run is a paid one); null when nothing is. */
export function scheduleProblem(cron: string): string | null {
  if (!isFiveFields(cron)) {
    return "Five fields: minute hour day month weekday.";
  }

  const gap = minimumGapMinutes(cron);

  return gap !== null && gap < MINIMUM_GAP_MINUTES ? `Runs must be at least ${MINIMUM_GAP_MINUTES} minutes apart: every run is a paid one.` : null;
}

/** A cron has five fields; PowerLoom checks the rest when the flow is saved. */
export function isFiveFields(cron: string): boolean {
  return cron.trim().split(/\s+/).length === FIELD_COUNT;
}

/** The zone label after a schedule's times: "(your time)" in this browser's zone, "(<zone>)" elsewhere; nothing while the browser is not known yet (the server render). */
export function zoneSuffix(timeZone: string, browserZone: string | null): string {
  return browserZone === null ? "" : ` ${zoneLabel(timeZone, browserZone)}`;
}

/** The summary with its zone label, when it names a time of day or a step from one; "Every 15 minutes" holds in any zone and takes none. */
export function zonedScheduleSummary(cron: string, timeZone: string, browserZone: string | null): string {
  const summary = scheduleSummary(cron);

  return NAMES_A_TIME.test(summary) ? `${summary}${zoneSuffix(timeZone, browserZone)}` : summary;
}

/** The time zone of this browser: where a new schedule's "09:00" is read. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Every day at 09:00 in the browser's time zone. */
export function defaultSchedule(): FlowSchedule {
  return { cron: DEFAULT_CRON, timeZone: browserTimeZone() };
}

// A custom cron the server would refuse for its spacing is not described as if it ran: the summary says it is not valid.
function customSummaryOf(cron: string): string {
  const gap = minimumGapMinutes(cron);

  if (isFiveFields(cron) && gap !== null && gap < MINIMUM_GAP_MINUTES) {
    return `Not valid: runs must be at least ${MINIMUM_GAP_MINUTES} minutes apart`;
  }

  return customWordsOf(cron) ?? CUSTOM_SUMMARY;
}

function customWordsOf(cron: string): string | null {
  const every = EVERY_N_MINUTES_CRON.exec(cron);
  const hourly = HOURLY_CRON.exec(cron);
  const monthly = MONTHLY_CRON.exec(cron);
  const days = LISTED_DAYS_CRON.exec(cron);

  if (every !== null) {
    return `Every ${every[1]} minutes`;
  }

  if (hourly !== null) {
    return `Every hour at :${hourly[1].padStart(2, "0")}`;
  }

  if (monthly !== null) {
    return atOf(`Day ${Number(monthly[3])} of each month`, monthly[2], monthly[1]);
  }

  return days === null ? null : atOf(listedDayNames(days[3]), days[2], days[1]);
}

// "<when> at HH:MM" for an hour and a minute in range, else null.
function atOf(when: string, hour: string, minute: string): string | null {
  return Number(hour) > 23 || Number(minute) > 59 ? null : `${when} at ${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}

// Each listed day once, in week order from Sunday; cron writes Sunday as 0 or 7.
function listedDayNames(days: string): string {
  const listed = new Set(days.split(",").map((day) => Number(day) % 7));

  return [...listed].sort((first, second) => first - second).map((day) => DAY_NAMES[day].slice(0, 3)).join(", ");
}

function baseForm(): ScheduleForm {
  return { repeat: "daily", time: DEFAULT_TIME, day: 1, hours: 6, cron: DEFAULT_CRON };
}

function presetFormOf(cron: string): ScheduleForm | null {
  return timePresetOf(cron) ?? hoursPresetOf(cron);
}

function timePresetOf(cron: string): ScheduleForm | null {
  const match = TIME_CRON.exec(cron);

  if (match === null || Number(match[1]) > 59 || Number(match[2]) > 23) {
    return null;
  }

  const time = `${match[2].padStart(2, "0")}:${match[1].padStart(2, "0")}`;
  const form = { ...baseForm(), time, cron };

  if (match[3] === "*") {
    return { ...form, repeat: "daily" };
  }

  if (match[3] === "1-5") {
    return { ...form, repeat: "weekdays" };
  }

  return { ...form, repeat: "weekly", day: Number(match[3]) % 7 };
}

// `M */N` runs from midnight, `M H/N` from hour H; both until the day ends.
function hoursPresetOf(cron: string): ScheduleForm | null {
  const match = HOURS_CRON.exec(cron);
  const hours = Number(match?.[3]);
  const start = match?.[2] === "*" ? 0 : Number(match?.[2]);

  if (match === null || Number(match[1]) > 59 || start > 23 || !HOUR_STEPS.includes(hours)) {
    return null;
  }

  return { ...baseForm(), repeat: "hours", hours, time: `${String(start).padStart(2, "0")}:${match[1].padStart(2, "0")}`, cron };
}

function timeParts(time: string): [number, number] {
  const [hour, minute] = time.split(":").map(Number);

  return [Number.isInteger(hour) ? hour : 9, Number.isInteger(minute) ? minute : 0];
}
