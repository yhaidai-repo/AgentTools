/** A cron's UTC time of day as words say it. */
export interface CronTimeReading {
  time: string;
  /** Days between the UTC weekday and the weekday at that moment in the shown zone: 0, 1, -1 or ±6. */
  dayShift: number;
}
