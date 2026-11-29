const MINUTES_PER_DAY = 1440;
const FIELD_COUNT = 5;
const FIELD_RANGES = { minute: [0, 59], hour: [0, 23] } as const;

/** The least minutes between two runs of a cron, from its minute and hour fields; Infinity for one run a day or less; null when the fields can't be read (the server judges those). */
export function minimumGapMinutes(cron: string): number | null {
  const fields = cron.trim().split(/\s+/);

  if (fields.length !== FIELD_COUNT) {
    return null;
  }

  const [minuteField, hourField, dayOfMonth, , dayOfWeek] = fields;
  const minutes = valuesOf(minuteField, ...FIELD_RANGES.minute);
  const hours = valuesOf(hourField, ...FIELD_RANGES.hour);

  if (minutes === null || hours === null) {
    return null;
  }

  const times = hours.flatMap((hour) => minutes.map((minute) => hour * 60 + minute)).sort((first, second) => first - second);

  return Math.min(innerGap(times), nextDayGap(times, dayOfMonth === "*" && dayOfWeek === "*"));
}

// The days of a day-restricted cron are not walked: its next-day runs are taken as far apart, as only a run every day can be close to the next.
function nextDayGap(times: readonly number[], runsEveryDay: boolean): number {
  return runsEveryDay ? times[0] + MINUTES_PER_DAY - times[times.length - 1] : Infinity;
}

function innerGap(times: readonly number[]): number {
  return times.reduce((least, time, index) => (index === 0 ? least : Math.min(least, time - times[index - 1])), Infinity);
}

// A field's values: `*`, `a`, `a-b`, `*/n`, `a/n`, `a-b/n` and lists of them; null for anything else or a value out of range.
function valuesOf(field: string, min: number, max: number): number[] | null {
  const parts = field.split(",").map((part) => partValuesOf(part, min, max));

  return parts.some((part) => part === null) ? null : [...new Set(parts.flat() as number[])];
}

function partValuesOf(part: string, min: number, max: number): number[] | null {
  const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);

  if (match === null) {
    return null;
  }

  const step = match[2] === undefined ? 1 : Number(match[2]);
  const [from, to] = rangeOf(match[1], match[2] !== undefined, min, max);

  return step < 1 || from < min || to > max || from > to ? null : Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);
}

// `a/n` runs from a to the end of the field; a plain `a` is that one value.
function rangeOf(text: string, isStepped: boolean, min: number, max: number): [number, number] {
  if (text === "*") {
    return [min, max];
  }

  const [from, to] = text.split("-").map(Number);

  return [from, to ?? (isStepped ? max : from)];
}
