using Microsoft.Extensions.Configuration;
using PowerLoom.Features.Status.Performance;

namespace PowerLoom.Api.Tests.Status;

public sealed class PerformanceRetentionTests
{
    [Theory]
    [InlineData(null, 24)]
    [InlineData("", 24)]
    [InlineData("48", 48)]
    [InlineData(" 168 ", 168)]
    [InlineData("169", 24)]
    [InlineData("0", 24)]
    [InlineData("a day", 24)]
    public void From_TheSetting_IsUsedOnlyWithinOneHourToAWeek(string? value, int expected)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [PerformanceRetention.Setting] = value }).Build();

        Assert.Equal(expected, PerformanceRetention.From(configuration).Hours);
    }
}
