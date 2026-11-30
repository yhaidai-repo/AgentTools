using PowerLoom.Features.Status.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Status;

// What the dashboard asks the user to look at about the schedules: a job that hasn't run for more than twice its usual gap, and a task a
// schedule made that no agent has started for a day.
public static class ScheduleAttentionRules
{
    public const string JobsComponent = "scheduled-jobs";
    public const string TasksComponent = "scheduled-tasks";

    public static readonly TimeSpan StalledTaskAfter = TimeSpan.FromHours(24);

    private const int MissedGaps = 2;

    public static IEnumerable<Attention> MissedRuns(IEnumerable<ScheduledJob> jobs, DateTimeOffset now)
    {
        return jobs.Where(job => IsOverdue(job, now)).Select(job => new Attention(JobsComponent, StateLevel.Degraded, $"The scheduled job {job.Key} last ran {job.LastFiredAt:u}, more than twice its usual gap ({GapOf(job, now)})."));
    }

    public static IEnumerable<Attention> StalledTasks(IEnumerable<StalledScheduledTask> tasks, DateTimeOffset now)
    {
        return tasks.Select(task => new Attention(TasksComponent, StateLevel.Degraded, $"{task.Id} ({task.Kind}, {task.Vault}) was made by its schedule {Hours(now - task.CreatedAt)} ago and no agent has started it."));
    }

    // A job never recorded has nothing to compare with; one whose cron can't be read has no gap.
    private static bool IsOverdue(ScheduledJob job, DateTimeOffset now)
    {
        var gap = CronDue.IntervalAround(job.Cron, now, job.TimeZone);

        return job.LastFiredAt is not null && gap is not null && now - job.LastFiredAt.Value > gap.Value * MissedGaps;
    }

    private static string GapOf(ScheduledJob job, DateTimeOffset now) => $"every {Hours(CronDue.IntervalAround(job.Cron, now, job.TimeZone)!.Value)}";

    private static string Hours(TimeSpan span) => span.TotalHours >= 1 ? $"{Math.Round(span.TotalHours)} h" : $"{Math.Round(span.TotalMinutes)} min";
}
