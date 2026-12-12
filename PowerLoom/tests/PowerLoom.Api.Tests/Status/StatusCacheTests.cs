using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Status;
using PowerLoom.Infrastructure.Runner.Models;

namespace PowerLoom.Api.Tests.Status;

[Collection(PowerLoomCollection.Name)]
public sealed class StatusCacheTests(PowerLoomHost host)
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan FiveSeconds = TimeSpan.FromSeconds(5);

    [Fact]
    public async Task A_second_status_within_the_cache_time_does_no_reads_and_one_after_it_reads_again()
    {
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();
        var clock = host.Host.Services.GetRequiredService<TestClock>();
        var cache = NewCache(FiveSeconds);

        clock.HeldAt = Noon;
        runner.Health = new RunnerHealth(true, ["AT-1-001"], 3, null);

        try
        {
            var first = await cache.ReadAsync(null, CancellationToken.None);

            runner.Health = FakeRunnerClient.Unreachable;
            clock.HeldAt = Noon.AddSeconds(4);

            var within = await cache.ReadAsync(null, CancellationToken.None);

            clock.HeldAt = Noon.AddSeconds(5);

            var after = await cache.ReadAsync(null, CancellationToken.None);

            Assert.Same(first, within);
            Assert.Equal("AT-1-001", within.Runner.RunningTask);
            Assert.NotSame(first, after);
            Assert.False(after.Runner.Reachable);
        }
        finally
        {
            clock.HeldAt = null;
            runner.Health = FakeRunnerClient.Unreachable;
        }
    }

    [Fact]
    public async Task Callers_at_the_same_time_share_one_read_and_each_vault_has_its_own()
    {
        var cache = NewCache(FiveSeconds);

        var together = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => cache.ReadAsync(PowerLoomHost.Vault, CancellationToken.None)));
        var everything = await cache.ReadAsync(null, CancellationToken.None);

        Assert.All(together, status => Assert.Same(together[0], status));
        Assert.NotSame(together[0], everything);
    }

    [Fact]
    public async Task A_cache_time_of_zero_reads_every_time()
    {
        var cache = NewCache(TimeSpan.Zero);

        var first = await cache.ReadAsync(null, CancellationToken.None);
        var second = await cache.ReadAsync(null, CancellationToken.None);

        Assert.NotSame(first, second);
    }

    [Theory]
    [InlineData(null, 5)]
    [InlineData("12", 12)]
    [InlineData("0", 0)]
    [InlineData("-3", 0)]
    public void The_cache_time_comes_from_the_setting_and_is_five_seconds_when_it_is_not_set(string? seconds, int expected)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(seconds is null ? [] : [new KeyValuePair<string, string?>(StatusCache.SecondsSetting, seconds)]).Build();

        Assert.Equal(TimeSpan.FromSeconds(expected), StatusCache.TtlFrom(configuration));
    }

    [Fact]
    public void The_test_host_reads_the_status_every_time()
    {
        Assert.Equal(TimeSpan.Zero, StatusCache.TtlFrom(host.Host.Services.GetRequiredService<IConfiguration>()));
    }

    private StatusCache NewCache(TimeSpan ttl)
    {
        return new StatusCache(host.Host.Services.GetRequiredService<IServiceScopeFactory>(), host.Host.Services.GetRequiredService<TimeProvider>(), ttl);
    }
}
