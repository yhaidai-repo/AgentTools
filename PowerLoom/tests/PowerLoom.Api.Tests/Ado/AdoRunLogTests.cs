using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Api.Tests.Probes;

namespace PowerLoom.Api.Tests.Ado;

public sealed class AdoRunLogTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 12, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_tick_sent_before_the_last_run_began_is_dropped_and_a_later_one_runs()
    {
        var clock = new TestClock { HeldAt = Start.AddMinutes(10) };
        var log = new AdoRunLog(clock);

        Assert.True(log.TryBegin("sync", "vault-a", Start));

        Assert.False(log.TryBegin("sync", "vault-a", Start.AddMinutes(5)));
        Assert.True(log.TryBegin("sync", "vault-a", Start.AddMinutes(11)));
    }

    [Fact]
    public void Each_job_and_vault_has_its_own_record()
    {
        var log = new AdoRunLog(new TestClock { HeldAt = Start });

        Assert.True(log.TryBegin("sync", "vault-a", Start));
        Assert.True(log.TryBegin("pull-requests", "vault-a", Start));
        Assert.True(log.TryBegin("sync", "vault-b", Start));
        Assert.False(log.TryBegin("sync", "vault-a", Start));
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(404, false)]
    [InlineData(401, false)]
    public void Only_a_request_that_got_no_answer_is_unreachable(int status, bool unreachable)
    {
        Assert.Equal(unreachable, new AdoRequestException(status, "x").IsUnreachable);
    }
}
