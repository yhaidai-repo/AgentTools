using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Scheduling;

// The same crons are probed in packages/core/src/cronSpacing.test.ts: the inline check of the forms and this rule give one answer.
public sealed class CronSpacingTests
{
    [Theory]
    [InlineData("* * * * *")]
    [InlineData("*/5 * * * *")]
    [InlineData("0,10 * * * *")]
    [InlineData("0,55 0,23 * * 1-5")]
    [InlineData("0,55 23,0 * * 1-5")]
    [InlineData("0,5 9 * * 1")]
    [InlineData("55,5 23,0 * * *")]
    [InlineData("0,14 9 1 * *")]
    public void A_cron_with_two_runs_closer_than_15_minutes_is_refused(string cron)
    {
        Assert.NotNull(CronSpacing.ProblemOf(cron));
    }

    [Theory]
    [InlineData("*/15 * * * *")]
    [InlineData("0,15 9 * * 1-5")]
    [InlineData("55 23 * * 1-5")]
    [InlineData("55 23,0 * * SUN")]
    [InlineData("0 9 1 * *")]
    [InlineData("0 0 13 * 5")]
    [InlineData("0 0 30 2 *")]
    [InlineData("0 9-11 * * MON-FRI")]
    public void A_cron_whose_runs_are_15_minutes_or_more_apart_is_kept(string cron)
    {
        Assert.Null(CronSpacing.ProblemOf(cron));
    }

    [Fact]
    public void A_schedule_is_checked_when_it_switches_on_or_ticks_differently_and_not_when_it_is_switched_off_or_saved_as_it_is()
    {
        Assert.True(CronSpacing.MustBeChecked(isOn: true, wasOn: false, isTimingChanged: false));
        Assert.True(CronSpacing.MustBeChecked(isOn: true, wasOn: true, isTimingChanged: true));
        Assert.False(CronSpacing.MustBeChecked(isOn: true, wasOn: true, isTimingChanged: false));
        Assert.False(CronSpacing.MustBeChecked(isOn: false, wasOn: true, isTimingChanged: true));
    }
}
