import type { CalendarPush } from "./CalendarPush";

// A vault's Google Calendar (user decision 2026-11-28), as the .NET backend saves it: the switch, the "PowerLoom" calendar
// PowerLoom made (empty: none yet) and the last write to it. The sign-in is the Google account's (GoogleDriveSettings).
export interface GoogleCalendarSettings {
  enabled: boolean;
  calendarId: string;
  lastPush: CalendarPush | null;
}
