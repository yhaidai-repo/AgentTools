using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Vaults;

// Work hours the user never chose, or saved as the shipped ones (UTC, Monday to Friday, 09:00-17:00), follow the PC's zone; hours that
// differ in anything are the user's own and are kept.
public sealed class WorkHoursDefaultsTests
{
    private static readonly HostTimeZone BangkokPc = new("Asia/Bangkok");

    [Fact]
    public void Nothing_saved_is_the_shipped_hours_in_the_PC_s_zone()
    {
        var hours = WorkHoursDefaults.EffectiveOf(null, BangkokPc);

        Assert.Equal(("Asia/Bangkok", "09:00", "17:00"), (hours.TimeZone, hours.Start, hours.End));
        Assert.Equal([1, 2, 3, 4, 5], hours.Days);
        Assert.Equal("Asia/Bangkok", WorkHoursDefaults.ZoneOf(null, BangkokPc));
    }

    [Fact]
    public void The_shipped_hours_saved_as_they_are_follow_the_PC_s_zone_whatever_the_order_of_the_days()
    {
        var saved = new WorkHoursSettings { TimeZone = "UTC", Days = [5, 3, 1, 2, 4, 4] };

        Assert.True(WorkHoursDefaults.IsShipped(saved));
        Assert.Equal("Asia/Bangkok", WorkHoursDefaults.EffectiveOf(saved, BangkokPc).TimeZone);
        Assert.Equal("Asia/Bangkok", WorkHoursDefaults.ZoneOf(saved, BangkokPc));
    }

    [Fact]
    public void A_zone_other_than_UTC_is_the_user_s_even_with_the_shipped_days_and_times()
    {
        var saved = new WorkHoursSettings { TimeZone = "Europe/Kyiv" };

        Assert.Same(saved, WorkHoursDefaults.EffectiveOf(saved, BangkokPc));
        Assert.Equal("Europe/Kyiv", WorkHoursDefaults.ZoneOf(saved, BangkokPc));
    }

    [Theory]
    [InlineData("08:00", "17:00", new[] { 1, 2, 3, 4, 5 })]
    [InlineData("09:00", "18:00", new[] { 1, 2, 3, 4, 5 })]
    [InlineData("09:00", "17:00", new[] { 1, 2, 3, 4 })]
    [InlineData("09:00", "17:00", new[] { 1, 2, 3, 4, 5, 6 })]
    public void UTC_with_other_hours_or_days_is_the_user_s_and_is_kept(string start, string end, int[] days)
    {
        var saved = new WorkHoursSettings { TimeZone = "UTC", Start = start, End = end, Days = [.. days] };

        Assert.Same(saved, WorkHoursDefaults.EffectiveOf(saved, BangkokPc));
        Assert.Equal("UTC", WorkHoursDefaults.ZoneOf(saved, BangkokPc));
    }

    [Fact]
    public void The_shipped_hours_saved_with_the_chosen_flag_stay_UTC()
    {
        var saved = new WorkHoursSettings { Chosen = true };

        Assert.True(WorkHoursDefaults.IsChosen(saved));
        Assert.Same(saved, WorkHoursDefaults.EffectiveOf(saved, BangkokPc));
        Assert.Equal("UTC", WorkHoursDefaults.ZoneOf(saved, BangkokPc));
    }

    [Fact]
    public void A_chosen_zone_PowerLoom_cannot_read_is_the_PC_s_zone()
    {
        var saved = new WorkHoursSettings { TimeZone = "Nowhere/Land" };

        Assert.Equal("Asia/Bangkok", WorkHoursDefaults.ZoneOf(saved, BangkokPc));
    }
}
