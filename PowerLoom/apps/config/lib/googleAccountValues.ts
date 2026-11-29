import { allowsGoogleCalendar, type GoogleCalendarSettings, type GoogleDriveSettings } from "@powerloom/core";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";

// The browser never gets the secret or the token, only whether a secret is saved.
export function googleDriveValues(drive: GoogleDriveSettings): GoogleDriveValues {
  return { enabled: drive.enabled, clientId: drive.clientId, hasClientSecret: drive.clientSecret.length > 0, account: drive.account, folders: drive.folders };
}

export function googleCalendarValues(drive: GoogleDriveSettings, calendar: GoogleCalendarSettings): GoogleCalendarValues {
  return { enabled: calendar.enabled, signIn: googleSignInOf(drive), hasCalendar: calendar.calendarId.length > 0, lastPush: calendar.lastPush };
}

function googleSignInOf(drive: GoogleDriveSettings): GoogleCalendarValues["signIn"] {
  if (!drive.refreshToken) {
    return "none";
  }

  return allowsGoogleCalendar(drive.grantedScopes) ? "withCalendar" : "withoutCalendar";
}
