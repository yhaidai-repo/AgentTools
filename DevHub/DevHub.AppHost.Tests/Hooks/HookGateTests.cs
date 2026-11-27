using DevHub.AppHost.Hooks;

namespace DevHub.AppHost.Tests.Hooks;

public sealed class HookGateTests
{
    [Fact]
    public async Task RunOnceAsync_RunsOnceWhileSeveralCallersRace()
    {
        var gate = new HookGate();
        var runs = 0;

        Task Run()
        {
            Interlocked.Increment(ref runs);

            return Task.Delay(200);
        }

        await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => gate.RunOnceAsync("patch|repo", Run)));

        Assert.Equal(1, runs);
    }

    [Fact]
    public async Task RunOnceAsync_RunsAgainForAnotherKey()
    {
        var gate = new HookGate();
        var runs = 0;

        Task Run()
        {
            Interlocked.Increment(ref runs);

            return Task.CompletedTask;
        }

        await gate.RunOnceAsync("patch|repo-a", Run);
        await gate.RunOnceAsync("patch|repo-b", Run);
        await gate.RunOnceAsync("patch|repo-a", Run);

        Assert.Equal(2, runs);
    }

    [Fact]
    public async Task RunOnceAsync_ShowsTheFailureToEveryWaiterAndTriesAgainLater()
    {
        var gate = new HookGate();
        var runs = 0;

        async Task Fail()
        {
            Interlocked.Increment(ref runs);

            await Task.Delay(100);

            throw new InvalidOperationException("patch failed");
        }

        var waiters = Enumerable.Range(0, 3).Select(_ => Assert.ThrowsAsync<InvalidOperationException>(() => gate.RunOnceAsync("patch|repo", Fail)));

        await Task.WhenAll(waiters);

        Assert.Equal(1, runs);

        await gate.RunOnceAsync("patch|repo", () =>
        {
            Interlocked.Increment(ref runs);

            return Task.CompletedTask;
        });

        Assert.Equal(2, runs);
    }
}
