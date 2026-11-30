namespace PowerLoom.Contracts;

// The setting of a flow whose trigger is Schedule: `Cron` is five fields read in the time zone of the flow's vault (its Work hours zone, this
// PC's when none is chosen; user decision 2026-12-01: a schedule has no zone of its own), so "0 9 * * 1-5" is 09:00 on weekdays on the wall
// clock of that zone, daylight saving included. A `timeZone` sent by an older client is ignored.
public sealed record FlowSchedule(string Cron);
