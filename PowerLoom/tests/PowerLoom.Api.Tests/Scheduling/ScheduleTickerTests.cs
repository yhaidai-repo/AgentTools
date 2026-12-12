using System.Reflection;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Persistence;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Api.Tests.Probes;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Scheduling;

[Collection(PowerLoomCollection.Name)]
public sealed class ScheduleTickerTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task A_tick_publishes_the_lines_due_that_minute()
    {
        var ticker = host.Host.Services.GetRequiredService<ScheduleTicker>();
        var tenPast = new DateTimeOffset(2026, 1, 1, 10, 10, 0, TimeSpan.Zero);

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => ticker.TickAsync(tenPast, CancellationToken.None));

        var probe = session.Executed.SingleMessage<VaultProbe>();

        Assert.Equal(ProbeCronSource.EveryMinute, probe.Key);
        Assert.Equal(tenPast, ticker.LastTickAt);
    }

    [Fact]
    public async Task Messages_of_one_vault_never_run_at_the_same_time()
    {
        var log = host.Host.Services.GetRequiredService<ProbeLog>();
        var probes = Enumerable.Range(1, 5).Select(number => new VaultProbe("busy-vault", $"probe-{number}")).ToList();

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(bus => PublishAllAsync(bus, probes));

        Assert.Equal(5, session.Executed.MessagesOf<VaultProbe>().Count());
        Assert.Equal(1, log.MaxConcurrent);
    }

    [Fact]
    public async Task A_publish_that_throws_leaves_the_occurrence_unrecorded_and_the_next_tick_publishes_it()
    {
        const string key = "ticker-throwing-bus";

        var line = CatchUpLine(key);

        await FailingTicker(line).TickAsync(NewYear.AddHours(7), CancellationToken.None);

        Assert.DoesNotContain(key, await LastFiredAsync());

        var published = await PublishedCountAsync(line, NewYear.AddHours(7).AddMinutes(1), key);

        Assert.Equal(1, published);
        Assert.Equal(NewYear.AddHours(3), (await LastFiredAsync())[key]);
    }

    [Fact]
    public async Task A_publish_that_throws_restores_the_previous_record()
    {
        const string key = "ticker-throwing-bus-previous";

        await RecordFiredAsync(key, NewYear);
        await FailingTicker(CatchUpLine(key)).TickAsync(NewYear.AddHours(7), CancellationToken.None);

        Assert.Equal(NewYear, (await LastFiredAsync())[key]);
    }

    private static readonly DateTimeOffset NewYear = new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static CatchUpProbeCronSource CatchUpLine(string key)
    {
        var line = new CronEntry(key, "0 3 1 1 *", new VaultProbe(PowerLoomHost.Vault, key), CatchUpFrom: NewYear);

        return new CatchUpProbeCronSource { Entries = [line] };
    }

    private ScheduleTicker FailingTicker(CatchUpProbeCronSource source)
    {
        var services = new ServiceCollection();

        services.AddSingleton(DispatchProxy.Create<IMessageBus, ThrowingBus>());
        services.AddScoped(_ => new ScheduleFireStore(host.Host.Services.CreateScope().ServiceProvider.GetRequiredService<PowerLoomDbContext>()));

        return new ScheduleTicker([source], services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(), NullLogger<ScheduleTicker>.Instance);
    }

    private async Task<int> PublishedCountAsync(CatchUpProbeCronSource source, DateTimeOffset minute, string key)
    {
        var ticker = new ScheduleTicker([source], host.Host.Services.GetRequiredService<IServiceScopeFactory>(), NullLogger<ScheduleTicker>.Instance);

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => ticker.TickAsync(minute, CancellationToken.None));

        return session.Executed.MessagesOf<VaultProbe>().Count(probe => probe.Key == key);
    }

    private async Task<IReadOnlyDictionary<string, DateTimeOffset>> LastFiredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().LastFiredAsync(CancellationToken.None);
    }

    private async Task RecordFiredAsync(string key, DateTimeOffset occurrence)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().RecordAsync(key, occurrence, CancellationToken.None);
    }

    private class ThrowingBus : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? method, object?[]? args) => throw new InvalidOperationException("The broker is down.");
    }

    // A method, not a lambda: an async lambda fits both the Task and the ValueTask overload.
    private static async Task PublishAllAsync(IMessageContext bus, IEnumerable<VaultProbe> probes)
    {
        foreach (var probe in probes)
            await bus.PublishAsync(probe);
    }
}
