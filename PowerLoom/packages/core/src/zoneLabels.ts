/** What a time of day is read in, when it is the viewer's own clock. */
export const YOUR_TIME = "(your time)";

/** A time's zone as every page labels it (user request 2026-11-30): "(your time)" when it is the viewer's zone, else "(<zone>)". */
export function zoneLabel(timeZone: string, viewerZone: string): string {
  return timeZone === viewerZone ? YOUR_TIME : `(${timeZone})`;
}
