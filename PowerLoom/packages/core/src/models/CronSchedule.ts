/** A cron read into the values each field allows (weekdays 0 to 6, Sunday 0), as the server walks them. */
export interface CronSchedule {
  minutes: number[];
  hours: number[];
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
}
