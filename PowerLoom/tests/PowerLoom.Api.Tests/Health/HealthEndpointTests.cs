using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Infrastructure.Health;
using PowerLoom.Infrastructure.Scheduling;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Health;

[Collection(PowerLoomCollection.Name)]
public sealed class HealthEndpointTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task The_database_and_the_ticker_are_healthy_after_start()
    {
        var ticker = host.Host.Services.GetRequiredService<ScheduleTicker>();

        await WaitUntilStartedAsync(ticker);
        await TickCurrentMinuteAsync(ticker);

        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url(HealthSetup.Path);
            scenario.StatusCodeShouldBeOk();
            scenario.ContentShouldBe("Healthy");
        });
    }

    // No runner in the tests: degraded, never unhealthy (PowerLoom runs without it).
    [Fact]
    public async Task The_runner_check_is_degraded_while_the_runner_does_not_answer()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url(HealthSetup.RunnerPath);
            scenario.StatusCodeShouldBeOk();
            scenario.ContentShouldBe("Degraded");
        });
    }

    // A hosted service runs on its own thread: the host can be up before the ticker has started.
    private static async Task WaitUntilStartedAsync(ScheduleTicker ticker)
    {
        using var deadline = new CancellationTokenSource(Timeout);

        while (ticker.StartedAt is null)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), deadline.Token);
        }
    }

    // Other tests tick the shared ticker at dates of their own, which reads as a silent ticker until its next real minute.
    private Task TickCurrentMinuteAsync(ScheduleTicker ticker)
    {
        var clock = host.Host.Services.GetRequiredService<TimeProvider>();
        var minute = CronDue.MinuteOf(clock.GetUtcNow());
        var tracking = host.Host.Services.TrackActivity().Timeout(Timeout).DoNotAssertOnExceptionsDetected();

        return tracking.ExecuteAndWaitAsync(_ => ticker.TickAsync(minute, CancellationToken.None));
    }
}
