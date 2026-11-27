using DevHub.AppHost.Hooks;

namespace DevHub.AppHost.Tests.Hooks;

public sealed class HookEnvironmentTests
{
    [Fact]
    public void TryCollect_KeepsEverythingAfterTheFirstEqualsSign()
    {
        var environment = new HookEnvironment();

        var collected = environment.TryCollect("api", "devhub-env: CONNECTION=a=b;c=d");

        Assert.True(collected);
        Assert.Equal("a=b;c=d", environment.For("api")["CONNECTION"]);
    }

    [Theory]
    [InlineData("just a log line")]
    [InlineData("devhub-env: no-equals-sign")]
    [InlineData("devhub-env: =no-name")]
    public void TryCollect_IgnoresLinesThatAreNoAnnouncement(string line)
    {
        var environment = new HookEnvironment();

        Assert.False(environment.TryCollect("api", line));
        Assert.Empty(environment.For("api"));
    }

    [Fact]
    public void Clear_ForgetsOneResourceOnly()
    {
        var environment = new HookEnvironment();

        environment.TryCollect("api", "devhub-env: A=1");
        environment.TryCollect("web", "devhub-env: B=2");
        environment.Clear("api");

        Assert.Empty(environment.For("api"));
        Assert.Equal("2", environment.For("web")["B"]);
    }
}
