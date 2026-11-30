namespace PowerLoom.Features.Tasks.Schedules;

// One tick of a task schedule (its cron): the schedule's task when one is needed. `Occurrence` is the cron time the tick is for (a time
// missed while PowerLoom was off arrives late, once); null for a person's "Create now".
public sealed record CreateScheduledTask(int ScheduleId, DateTimeOffset? Occurrence = null);
