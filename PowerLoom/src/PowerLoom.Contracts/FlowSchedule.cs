namespace PowerLoom.Contracts;

// The setting of a flow whose trigger is Schedule: `Cron` is five fields read in the IANA time zone `TimeZone` (the browser's when the
// flow was saved), so "0 9 * * 1-5" is 09:00 on weekdays on the wall clock of that zone, daylight saving included.
public sealed record FlowSchedule(string Cron, string TimeZone);
