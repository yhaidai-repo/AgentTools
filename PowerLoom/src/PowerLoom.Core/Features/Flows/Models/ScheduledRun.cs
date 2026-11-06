namespace PowerLoom.Features.Flows.Models;

// What a schedule's tick adds to a new-task run: the schedule the execution and its task belong to, and the repos the
// task may read when it has no PBI. Not part of the API: only TaskScheduling starts a scheduled run.
public sealed record ScheduledRun(int ScheduleId, IReadOnlyList<string> Repos);
