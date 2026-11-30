using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Scheduling;

// The zone of the PC PowerLoom runs on comes from POWERLOOM_TIME_ZONE; without a zone PowerLoom can read it is UTC.
public sealed class HostTimeZoneTests
{
    [Theory]
    [InlineData("Asia/Bangkok", "Asia/Bangkok")]
    [InlineData("  Europe/Kyiv ", "Europe/Kyiv")]
    [InlineData("Etc/UTC", "Etc/UTC")]
    // What the install writes for the Windows zones FLE and Argentina Standard Time.
    [InlineData("Europe/Kiev", "Europe/Kiev")]
    [InlineData("America/Argentina/Buenos_Aires", "America/Argentina/Buenos_Aires")]
    [InlineData("UTC", "UTC")]
    public void A_zone_PowerLoom_can_read_is_the_PC_s_zone(string configured, string expected)
    {
        Assert.Equal(expected, new HostTimeZone(configured).Id);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Mars/Base")]
    [InlineData("FLE Standard Time")]
    public void No_zone_or_one_PowerLoom_cannot_read_is_UTC(string? configured)
    {
        Assert.Equal("UTC", new HostTimeZone(configured).Id);
    }
}
