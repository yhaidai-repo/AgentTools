// A vault's working time (config key `vault:<name>:workHours`, which PowerLoom writes): the user's own stages of a task are
// planned inside it.
export interface WorkHours {
  /** IANA id, e.g. Europe/Kyiv. */
  timeZone: string;
  /** ISO weekdays: 1 is Monday, 7 is Sunday. */
  days: number[];
  /** "HH:mm" in the time zone. */
  start: string;
  /** "HH:mm" in the time zone, later than the start. */
  end: string;
}
