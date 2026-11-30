namespace PowerLoom.Features.Tasks.Schedules;

// The key of a task a schedule created: the schedule and the tick's time, so every tick's task is told apart. LineOf is the schedule's own
// key in the record of what ran (ScheduleFireStore) and on the status page.
public static class ScheduleKeys
{
    private const string LinePrefix = "task-schedule:";

    public static string Of(int scheduleId) => $"schedule:{scheduleId}:{DateTime.UtcNow:O}";

    public static string LineOf(int scheduleId) => LinePrefix + scheduleId;
}
