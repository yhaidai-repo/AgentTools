using PowerLoom.Features.Status;
using PowerLoom.Features.Status.Models;

namespace PowerLoom.Api.Tests.Status;

public sealed class ScheduleAttentionRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 30, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_daily_job_that_last_ran_eleven_days_ago_needs_attention()
    {
        var job = new ScheduledJob("cleanup:work-projects", "0 3 * * *", null, new DateTimeOffset(2026, 11, 19, 3, 0, 0, TimeSpan.Zero));

        var attention = Assert.Single(ScheduleAttentionRules.MissedRuns([job], Now));

        Assert.Equal((ScheduleAttentionRules.JobsComponent, StateLevel.Degraded), (attention.Component, attention.Severity));
        Assert.Contains("cleanup:work-projects", attention.Message);
        Assert.Contains("every 24 h", attention.Message);
    }

    [Fact]
    public void A_daily_job_that_ran_this_morning_or_yesterday_is_fine()
    {
        var thisMorning = new ScheduledJob("a", "0 3 * * *", null, new DateTimeOffset(2026, 11, 30, 3, 0, 0, TimeSpan.Zero));
        var yesterday = new ScheduledJob("b", "0 3 * * *", null, new DateTimeOffset(2026, 11, 29, 3, 0, 0, TimeSpan.Zero));
        var aDayAndAHalfAgo = new ScheduledJob("c", "0 3 * * *", null, new DateTimeOffset(2026, 11, 28, 13, 0, 0, TimeSpan.Zero));

        Assert.Empty(ScheduleAttentionRules.MissedRuns([thisMorning, yesterday, aDayAndAHalfAgo], Now));
    }

    [Fact]
    public void A_job_never_recorded_has_nothing_to_compare_with()
    {
        Assert.Empty(ScheduleAttentionRules.MissedRuns([new ScheduledJob("a", "0 3 * * *", null, null)], Now));
    }

    [Fact]
    public void A_stalled_scheduled_task_names_its_age()
    {
        var task = new StalledScheduledTask("VR-006", "vault-review", "work-projects", Now.AddHours(-75));

        var attention = Assert.Single(ScheduleAttentionRules.StalledTasks([task], Now));

        Assert.Equal(ScheduleAttentionRules.TasksComponent, attention.Component);
        Assert.Contains("VR-006", attention.Message);
        Assert.Contains("75 h", attention.Message);
    }
}
