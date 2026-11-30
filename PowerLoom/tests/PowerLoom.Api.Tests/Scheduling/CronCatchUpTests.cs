using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Scheduling;

public sealed class CronCatchUpTests
{
    private const string Daily = "0 3 * * *";

    private static readonly DateTimeOffset Morning = new(2026, 11, 30, 7, 40, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset ThreeAm = new(2026, 11, 30, 3, 0, 0, TimeSpan.Zero);
    private static readonly IReadOnlyDictionary<string, DateTimeOffset> Nothing = new Dictionary<string, DateTimeOffset>();

    [Fact]
    public void A_line_without_catch_up_runs_only_at_its_exact_minute()
    {
        var entry = new CronEntry("job", Daily, new object());

        Assert.Equal(ThreeAm, CronCatchUp.OccurrenceToRun(entry, Nothing, ThreeAm));
        Assert.Null(CronCatchUp.OccurrenceToRun(entry, Nothing, Morning));
    }

    [Fact]
    public void A_missed_occurrence_runs_at_the_next_tick()
    {
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: DateTimeOffset.MinValue);
        var yesterday = ThreeAm.AddDays(-1);

        var occurrence = CronCatchUp.OccurrenceToRun(entry, new Dictionary<string, DateTimeOffset> { ["job"] = yesterday }, Morning);

        Assert.Equal(ThreeAm, occurrence);
    }

    [Fact]
    public void Several_missed_days_run_once_as_the_latest_occurrence()
    {
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: DateTimeOffset.MinValue);
        var lastWeek = ThreeAm.AddDays(-7);

        var occurrence = CronCatchUp.OccurrenceToRun(entry, new Dictionary<string, DateTimeOffset> { ["job"] = lastWeek }, Morning);

        Assert.Equal(ThreeAm, occurrence);
    }

    [Fact]
    public void An_occurrence_already_run_does_not_run_again()
    {
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: DateTimeOffset.MinValue);

        var occurrence = CronCatchUp.OccurrenceToRun(entry, new Dictionary<string, DateTimeOffset> { ["job"] = ThreeAm }, Morning);

        Assert.Null(occurrence);
    }

    [Fact]
    public void A_line_never_run_catches_up_its_latest_occurrence()
    {
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: DateTimeOffset.MinValue);

        Assert.Equal(ThreeAm, CronCatchUp.OccurrenceToRun(entry, Nothing, Morning));
    }

    [Fact]
    public void An_occurrence_from_before_the_line_was_saved_does_not_run()
    {
        var savedAfterThreeAm = ThreeAm.AddHours(2);
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: savedAfterThreeAm);

        Assert.Null(CronCatchUp.OccurrenceToRun(entry, Nothing, Morning));
    }

    [Fact]
    public void An_occurrence_older_than_the_catch_up_limit_does_not_run()
    {
        var yearly = new CronEntry("job", "0 3 1 1 *", new object(), CatchUpFrom: DateTimeOffset.MinValue);
        var farLater = new DateTimeOffset(2026, 3, 15, 8, 0, 0, TimeSpan.Zero);

        Assert.Null(CronCatchUp.OccurrenceToRun(yearly, Nothing, farLater));
    }

    [Fact]
    public void Without_a_record_of_the_last_runs_a_line_runs_only_at_its_exact_minute()
    {
        var entry = new CronEntry("job", Daily, new object(), CatchUpFrom: DateTimeOffset.MinValue);

        Assert.Null(CronCatchUp.OccurrenceToRun(entry, null, Morning));
        Assert.Equal(ThreeAm, CronCatchUp.OccurrenceToRun(entry, null, ThreeAm));
    }

    [Fact]
    public void An_unreadable_cron_never_runs()
    {
        var entry = new CronEntry("job", "not a cron", new object(), CatchUpFrom: DateTimeOffset.MinValue);

        Assert.Null(CronCatchUp.OccurrenceToRun(entry, Nothing, Morning));
    }

    [Theory]
    [InlineData("0 3 * * *", 24)]
    [InlineData("*/15 * * * *", 0.25)]
    [InlineData("0 6 * * 1", 168)]
    public void The_gap_around_a_moment_is_the_distance_between_the_runs_either_side(string cron, double hours)
    {
        Assert.Equal(TimeSpan.FromHours(hours), CronDue.IntervalAround(cron, Morning));
    }
}
