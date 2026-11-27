// How a write of the schedule to the vault's Google Calendar went.
export interface CalendarPush {
  at: string;
  ok: boolean;
  error: string | null;
}
