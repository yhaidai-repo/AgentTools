// The Work hours' time zone field: it says the zone is this PC's while the vault chose none and the select still shows that zone.
export function timeZoneLabel(zone: string, saved: string, fromThisPc: boolean): string {
  return fromThisPc && zone === saved ? "Time zone (from this PC)" : "Time zone";
}
