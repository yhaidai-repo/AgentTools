import type { PowerLoomDb } from "@powerloom/db";
import type { GoogleCalendarSettings } from "./models/GoogleCalendarSettings";
import { readValue, vaultSettingKey } from "./settings";

const GOOGLE_CALENDAR_KEY = "googleCalendar";

// The same list as GoogleScopes.Calendar in PowerLoom's Google integration.
export const GOOGLE_CALENDAR_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.app.created", "https://www.googleapis.com/auth/calendar.events.freebusy"];

export async function readGoogleCalendarSettings(db: PowerLoomDb, vault: string): Promise<GoogleCalendarSettings> {
  const stored = await readValue<Partial<GoogleCalendarSettings>>(db, vaultSettingKey(vault, GOOGLE_CALENDAR_KEY));

  return { enabled: stored?.enabled ?? false, calendarId: stored?.calendarId ?? "", lastPush: stored?.lastPush ?? null };
}

// A user may untick a permission on Google's consent page, so each is checked.
export function allowsGoogleCalendar(grantedScopes: string[]): boolean {
  return GOOGLE_CALENDAR_SCOPES.every((scope) => grantedScopes.includes(scope));
}
