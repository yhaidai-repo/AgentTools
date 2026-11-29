import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";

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

/** "Weekdays at 09:00", "Every 6 hours from 09:30", or the cron itself for a custom one. */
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
      return `Cron ${form.cron.trim()}`;
  }
}

/** A cron has five fields; PowerLoom checks the rest when the flow is saved. */
export function isFiveFields(cron: string): boolean {
  return cron.trim().split(/\s+/).length === FIELD_COUNT;
}

/** The time zone of this browser: where a new schedule's "09:00" is read. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Every day at 09:00 in the browser's time zone. */
export function defaultSchedule(): FlowSchedule {
  return { cron: DEFAULT_CRON, timeZone: browserTimeZone() };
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
