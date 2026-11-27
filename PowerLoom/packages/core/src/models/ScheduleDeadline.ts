// What decides whether a planned result is late, and the time zone planned times are shown in.
export interface ScheduleDeadline {
  sprintPath: string | null;
  /** The current sprint's last day as YYYY-MM-DD. */
  sprintFinish: string | null;
  timeZone: string;
}
