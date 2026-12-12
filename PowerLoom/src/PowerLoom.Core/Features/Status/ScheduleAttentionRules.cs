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
        return jobs.Where(job => job.LastFiredAt is not null)
            .Select(job => (Job: job, Gap: CronDue.IntervalAround(job.Cron, now, job.TimeZone)))
            .Where(entry => IsOverdue(entry.Job, entry.Gap, now))
            .Select(entry => new Attention(JobsComponent, StateLevel.Degraded, $"The scheduled job {entry.Job.Key} last ran {entry.Job.LastFiredAt:u}, more than twice its usual gap ({GapOf(entry.Gap!.Value)})."));
    }

    public static IEnumerable<Attention> StalledTasks(IEnumerable<StalledScheduledTask> tasks, DateTimeOffset now)
    {
        return tasks.Select(task => new Attention(TasksComponent, StateLevel.Degraded, $"{task.Id} ({task.Kind}, {task.Vault}) was made by its schedule {Hours(now - task.CreatedAt)} ago and no agent has started it."));
    }

    // A job never recorded has nothing to compare with; one whose cron can't be read has no gap.
    private static bool IsOverdue(ScheduledJob job, TimeSpan? gap, DateTimeOffset now)
    {
        return job.LastFiredAt is not null && gap is not null && now - job.LastFiredAt.Value > gap.Value * MissedGaps;
    }

    private static string GapOf(TimeSpan gap) => $"every {Hours(gap)}";

    private static string Hours(TimeSpan span) => span.TotalHours >= 1 ? $"{Math.Round(span.TotalHours)} h" : $"{Math.Round(span.TotalMinutes)} min";
}
