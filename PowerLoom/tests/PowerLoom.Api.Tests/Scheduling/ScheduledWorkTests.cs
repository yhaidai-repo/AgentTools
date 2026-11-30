using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Infrastructure.Scheduling.Models;

namespace PowerLoom.Api.Tests.Scheduling;

// The one rule a flow's schedule and a task schedule share: both sources build a ScheduleLine and ask ScheduledWork what is due.
public sealed class ScheduledWorkTests
{
    private const string NineEveryDay = "0 9 * * *";

    private static readonly DateTimeOffset Saved = new(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Noon = new(2026, 11, 30, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset NineToday = new(2026, 11, 30, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Downtime_across_one_occurrence_gives_one_run_with_that_occurrence()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, Saved, NineToday.AddDays(-1));

        Assert.Equal(NineToday, ScheduledWork.DueOccurrence(line, Noon));
    }

    [Fact]
    public void Downtime_across_three_occurrences_still_gives_one_run_for_the_latest()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, Saved, NineToday.AddDays(-4));

        Assert.Equal(NineToday, ScheduledWork.DueOccurrence(line, Noon));
    }

    [Fact]
    public void A_schedule_saved_after_the_time_gets_no_run_for_it()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, NineToday.AddHours(1), null);

        Assert.Null(ScheduledWork.DueOccurrence(line, Noon));
    }

    [Fact]
    public void An_occurrence_already_recorded_never_runs_twice()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, Saved, NineToday);

        Assert.Null(ScheduledWork.DueOccurrence(line, NineToday));
        Assert.Null(ScheduledWork.DueOccurrence(line, Noon));
    }

    [Fact]
    public void The_cron_is_read_in_the_zone_the_schedule_names()
    {
        var line = new ScheduleLine("job", NineEveryDay, "Europe/Kyiv", Saved, null);
        var sevenUtc = new DateTimeOffset(2026, 11, 30, 7, 0, 0, TimeSpan.Zero);

        Assert.Equal(sevenUtc, ScheduledWork.DueOccurrence(line, sevenUtc));
        Assert.Equal(sevenUtc.AddDays(-1), ScheduledWork.DueOccurrence(line, sevenUtc.AddMinutes(-1)));
    }

    [Fact]
    public void The_due_entry_carries_the_message_for_the_occurrence_and_is_due_on_every_minute()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, Saved, null);

        var entry = ScheduledWork.DueEntry(line, Noon, occurrence => occurrence);

        Assert.Equal(("job", "* * * * *", NineToday), (entry!.Key, entry.Cron, entry.Message));
    }

    [Fact]
    public void Nothing_due_gives_no_entry()
    {
        var line = new ScheduleLine("job", NineEveryDay, null, Saved, NineToday);

        Assert.Null(ScheduledWork.DueEntry(line, Noon, occurrence => occurrence));
    }
}
