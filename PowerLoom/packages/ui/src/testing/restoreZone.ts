/** Puts the process back into the zone it was in before a test set `TZ`. */
export function restoreZone(zone: string | undefined): void {
  if (zone === undefined) {
    delete process.env.TZ;

    return;
  }

  process.env.TZ = zone;
}
