const FORMAT: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

// E.g. "Mon 30 Nov, 09:00", read in the vault's work-hours time zone, whatever zone the viewer or the server is in.
// Assembled from parts so the text doesn't change with the punctuation a locale's data puts between them.
export function plannedTime(moment: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { ...FORMAT, timeZone }).formatToParts(moment);
  const part = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return `${part.weekday} ${part.day} ${part.month}, ${part.hour}:${part.minute}`;
}
