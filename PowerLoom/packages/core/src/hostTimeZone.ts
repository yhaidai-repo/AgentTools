export const HOST_TIME_ZONE_VARIABLE = "POWERLOOM_TIME_ZONE";
const UTC = "UTC";

/** The zone of the PC PowerLoom runs on (user decision 2026-12-01: a zone nobody chose is the user's own, not UTC): the IANA id the install and
 *  every deploy write into .env as POWERLOOM_TIME_ZONE and compose passes on; UTC when it is missing or not a zone this runtime knows. */
export function hostTimeZone(environment: Readonly<Record<string, string | undefined>> = process.env): string {
  const configured = environment[HOST_TIME_ZONE_VARIABLE]?.trim();

  return configured && isKnownZone(configured) ? configured : UTC;
}

function isKnownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });

    return true;
  } catch {
    return false;
  }
}
