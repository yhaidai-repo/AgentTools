import type { CalendarPush } from "@powerloom/core";

// What the Google Calendar part of the Google account card shows.
export interface GoogleCalendarValues {
  enabled: boolean;
  /** Whether someone is signed in, and with Calendar allowed. */
  signIn: "none" | "withoutCalendar" | "withCalendar";
  hasCalendar: boolean;
  lastPush: CalendarPush | null;
}
