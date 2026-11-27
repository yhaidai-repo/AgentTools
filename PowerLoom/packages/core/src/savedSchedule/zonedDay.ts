// The calendar day, as YYYY-MM-DD, that a moment falls on in a time zone.
export function zonedDay(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(moment);
}
