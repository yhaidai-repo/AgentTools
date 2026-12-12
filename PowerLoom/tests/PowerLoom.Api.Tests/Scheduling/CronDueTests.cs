using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Scheduling;

public sealed class CronDueTests
{
    private static readonly DateTimeOffset TenPast = new(2026, 1, 1, 10, 10, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("* * * * *", true)]
    [InlineData("*/5 * * * *", true)]
    [InlineData("10 10 * * *", true)]
    [InlineData("*/3 * * * *", false)]
    [InlineData("30 * * * *", false)]
    [InlineData("not a cron", false)]
    public void Due_when_the_minute_is_an_occurrence(string cron, bool due)
    {
        Assert.Equal(due, CronDue.IsDue(cron, TenPast));
    }

    // Kyiv is UTC+2 in winter and UTC+3 in summer: 09:00 on its wall clock is 07:00 UTC, then 06:00 UTC.
    [Theory]
    [InlineData(2026, 1, 15, 7, true)]
    [InlineData(2026, 1, 15, 6, false)]
    [InlineData(2026, 7, 15, 6, true)]
    [InlineData(2026, 7, 15, 7, false)]
    public void A_cron_is_read_in_the_zone_it_names_daylight_saving_included(int year, int month, int day, int hourUtc, bool due)
    {
        Assert.Equal(due, CronDue.IsDue("0 9 * * *", new DateTimeOffset(year, month, day, hourUtc, 0, 0, TimeSpan.Zero), "Europe/Kyiv"));
    }

    // On 2026-03-08 New York's clocks skip 02:00 to 03:00 (07:00 UTC): a cron at 02:30 still runs, at the first minute after the gap.
    [Theory]
    [InlineData(7, 0, true)]
    [InlineData(6, 59, false)]
    [InlineData(7, 1, false)]
    public void A_cron_inside_a_spring_forward_gap_is_due_once_at_the_end_of_the_gap(int hourUtc, int minute, bool due)
    {
        Assert.Equal(due, CronDue.IsDue("30 2 * * *", new DateTimeOffset(2026, 3, 8, hourUtc, minute, 0, TimeSpan.Zero), "America/New_York"));
    }

    // 2026-11-01 repeats 01:30 in New York (05:30 and 06:30 UTC): a cron at 01:30 runs once, the first time it comes.
    [Theory]
    [InlineData(5, true)]
    [InlineData(6, false)]
    public void A_cron_inside_a_fall_back_hour_is_due_once_the_first_time_it_comes(int hourUtc, bool due)
    {
        Assert.Equal(due, CronDue.IsDue("30 1 * * *", new DateTimeOffset(2026, 11, 1, hourUtc, 30, 0, TimeSpan.Zero), "America/New_York"));
    }

    [Theory]
    [InlineData("0 9 * * *", false)]
    [InlineData("0 9 * * 1-5", false)]
    [InlineData("0 */6 * * *", true)]
    [InlineData("0 9,17 * * *", true)]
    [InlineData("0 */12 * * *", true)]
    public void A_cron_firing_more_than_once_a_day_is_told_from_a_daily_one(string cron, bool moreThanOnce)
    {
        Assert.Equal(moreThanOnce, CronDue.FiresMoreThanOncePerDay(cron, new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero), "UTC"));
    }

    [Theory]
    [InlineData("*/5 * * * *", true)]
    [InlineData("0,10 * * * *", true)]
    [InlineData("*/15 * * * *", false)]
    [InlineData("0 9 * * *", false)]
    [InlineData("0,10 9 1 1 *", true)]
    public void A_cron_closer_than_the_gap_is_found_anywhere_in_the_year_ahead(string cron, bool tooOften)
    {
        Assert.Equal(tooOften, CronDue.FiresMoreOftenThan(cron, TimeSpan.FromMinutes(15), new DateTimeOffset(2026, 6, 1, 0, 0, 0, TimeSpan.Zero)));
    }

    [Theory]
    [InlineData("*/15 * * * *", 2026, 1, 1, 10, 0)]
    [InlineData("5 * * * *", 2026, 1, 1, 10, 5)]
    [InlineData("0 3 * * *", 2026, 1, 1, 3, 0)]
    [InlineData("0 6 * * 1", 2025, 12, 29, 6, 0)]
    public void The_latest_occurrence_is_found_in_the_smallest_window_that_has_one(string cron, int year, int month, int day, int hour, int minute)
    {
        Assert.Equal(new DateTimeOffset(year, month, day, hour, minute, 0, TimeSpan.Zero), CronDue.LatestBefore(cron, TenPast));
    }

    [Fact]
    public void The_latest_occurrence_at_the_asked_moment_counts_and_one_beyond_thirty_days_does_not()
    {
        Assert.Equal(TenPast, CronDue.LatestBefore("10 10 * * *", TenPast));
        Assert.Null(CronDue.LatestBefore("0 3 1 6 *", TenPast));
        Assert.Null(CronDue.LatestBefore("not a cron", TenPast));
        Assert.Null(CronDue.LatestBefore("* * * * *", TenPast, "Mars/Base"));
    }

    [Fact]
    public void An_unknown_zone_is_never_due_and_a_zone_left_out_is_utc()
    {
        Assert.False(CronDue.IsValid("0 9 * * *", "Mars/Base"));
        Assert.False(CronDue.IsDue("* * * * *", TenPast, "Mars/Base"));
        Assert.Null(CronDue.NextAfter("* * * * *", TenPast, "Mars/Base"));
        Assert.True(CronDue.IsDue("10 10 * * *", TenPast, null));
        Assert.Equal(new DateTimeOffset(2026, 1, 2, 9, 0, 0, TimeSpan.Zero), CronDue.NextAfter("0 9 * * *", TenPast, "UTC"));
    }

    [Fact]
    public void A_minute_drops_seconds_and_keeps_utc()
    {
        var local = new DateTimeOffset(2026, 1, 1, 12, 10, 45, TimeSpan.FromHours(2));

        Assert.Equal(TenPast, CronDue.MinuteOf(local));
    }
}
