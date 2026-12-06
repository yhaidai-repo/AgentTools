using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Status.Performance;
using PowerLoom.Features.Status.Performance.Models;

namespace PowerLoom.Api.Tests.Status;

[Collection(PowerLoomCollection.Name)]
public sealed class PerformanceEndpointTests(PowerLoomHost host)
{
    [Fact]
    public async Task Endpoint_ReturnsStoredMeasurementsAndGaps()
    {
        using var scope = host.Host.Services.CreateScope();
        var now = DateTime.UtcNow;
        var at = PerformanceAccumulator.MinuteOf(now.AddMinutes(-10));
        await scope.ServiceProvider.GetRequiredService<PerformanceStore>().SaveAsync(PerformanceServices.Api, [
            new(at, Guid.NewGuid(), 6, 120, 123456789, 1)
        ], now, default);
        var history = await host.Host.GetAsJson<PerformanceHistory>("/api/status/performance");
        Assert.NotNull(history);
        Assert.Equal(300, history.IntervalSeconds);
        Assert.Equal(PerformanceServices.Api, history.Service);
        var point = Assert.Single(history.Points, point => point.WorkingSetBytes == 123456789);
        Assert.Equal(6, point.RequestsPerMinute);
        Assert.Equal(20, point.AverageLatencyMs);
        Assert.Contains(history.Points, point => point.ObservedMinutes == 0 && point.RequestsPerMinute is null);
    }

    [Fact]
    public async Task Report_AServicesMinutes_AreReadBackForThatService()
    {
        var minute = PerformanceAccumulator.MinuteOf(DateTime.UtcNow.AddMinutes(-7));
        var report = new ReportedPerformance("config", [new ReportedPerformanceSample(minute, Guid.NewGuid(), 12, 240, 987654321, 1_200, null)]);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(report).ToUrl("/api/status/performance/samples");
            scenario.StatusCodeShouldBe(204);
        });

        var history = await host.Host.GetAsJson<PerformanceHistory>("/api/status/performance?service=config");

        Assert.NotNull(history);
        Assert.Contains("config", history.Services);
        var point = Assert.Single(history.Points, point => point.WorkingSetBytes == 987654321);
        Assert.Equal(20, point.AverageLatencyMs);
        Assert.Equal(2, point.CpuPercent);
    }

    [Theory]
    [InlineData("api")]
    [InlineData("grafana")]
    public async Task Report_AServiceNotOnTheList_IsRefused(string service)
    {
        var report = new ReportedPerformance(service, [new ReportedPerformanceSample(PerformanceAccumulator.MinuteOf(DateTime.UtcNow), Guid.NewGuid(), 1, 1, null, null, null)]);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(report).ToUrl("/api/status/performance/samples");
            scenario.StatusCodeShouldBe(400);
        });
    }

    [Fact]
    public async Task Report_AMinuteInTheFutureOrNegativeTotals_IsRefused()
    {
        var future = new ReportedPerformanceSample(PerformanceAccumulator.MinuteOf(DateTime.UtcNow.AddMinutes(5)), Guid.NewGuid(), 1, 1, null, null, null);
        var negative = new ReportedPerformanceSample(PerformanceAccumulator.MinuteOf(DateTime.UtcNow), Guid.NewGuid(), -1, 1, null, null, null);

        foreach (var sample in new[] { future, negative })
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Post.Json(new ReportedPerformance("web", [sample])).ToUrl("/api/status/performance/samples");
                scenario.StatusCodeShouldBe(400);
            });
        }
    }

    [Fact]
    public async Task Report_WithoutTheServiceToken_IsRefused()
    {
        var report = new ReportedPerformance("web", [new ReportedPerformanceSample(PerformanceAccumulator.MinuteOf(DateTime.UtcNow), Guid.NewGuid(), 1, 1, null, null, null)]);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(report).ToUrl("/api/status/performance/samples");
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "1");
            scenario.StatusCodeShouldBe(401);
        });
    }

    [Fact]
    public async Task Get_AnUnknownService_IsRefused()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url("/api/status/performance?service=grafana");
            scenario.StatusCodeShouldBe(400);
        });
    }
}
