using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Tests.Hosting;

// "Local if running": a call goes to the local instance when the called resource is started in this AppHost and to the
// environment's instance otherwise, like the old -Local routing. A switch overrides it either way.
public sealed class TargetChoicesTests
{
    private static readonly TargetManifest Auto = new()
    {
        Default = TargetManifest.AutoDefault,
        Options = new() { ["local"] = [], ["dev"] = [] },
    };

    private static TargetChoices ChoicesOf(TargetManifest target) => new(new Dictionary<string, TargetManifest> { ["bff"] = target });

    [Fact]
    public void Effective_GoesToTheLocalInstanceWhenTheCalledResourceIsStarted()
    {
        Assert.Equal("local", ChoicesOf(Auto).Effective("bff", _ => true));
    }

    [Fact]
    public void Effective_GoesToTheEnvironmentWhenTheCalledResourceIsNotStarted()
    {
        Assert.Equal("dev", ChoicesOf(Auto).Effective("bff", _ => false));
    }

    [Fact]
    public void Effective_FollowsTheCalledResourceWhenItStartsAndStopsLater()
    {
        var choices = ChoicesOf(Auto);
        var running = false;

        Assert.Equal("dev", choices.Effective("bff", _ => running));

        running = true;

        Assert.Equal("local", choices.Effective("bff", _ => running));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Effective_KeepsAnExplicitSwitchWhateverRuns(bool calledResourceStarted)
    {
        var toDev = ChoicesOf(Auto);
        var toLocal = ChoicesOf(Auto);

        toDev.Choose("bff", "dev");
        toLocal.Choose("bff", "local");

        Assert.Equal("dev", toDev.Effective("bff", _ => calledResourceStarted));
        Assert.Equal("local", toLocal.Effective("bff", _ => calledResourceStarted));
    }

    [Theory]
    [InlineData("Starting", true)]
    [InlineData("Waiting", true)]
    [InlineData("Running", true)]
    [InlineData("NotStarted", false)]
    [InlineData("Exited", false)]
    [InlineData("FailedToStart", false)]
    [InlineData(null, false)]
    public void IsStarted_CountsEveryStateOfAResourceThatWasStartedHere(string? state, bool started)
    {
        Assert.Equal(started, TargetChoices.IsStarted(state));
    }

    // A portal and the service it calls start together: the service is still Starting or Waiting when the portal resolves.
    [Theory]
    [InlineData("Starting")]
    [InlineData("Waiting")]
    public void Effective_GoesLocalWhileTheCalledResourceIsStillComingUp(string state)
    {
        Assert.Equal("local", ChoicesOf(Auto).Effective("bff", _ => TargetChoices.IsStarted(state)));
        Assert.Equal("dev", ChoicesOf(Auto).Effective("bff", _ => TargetChoices.IsStarted("NotStarted")));
    }

    [Fact]
    public void Effective_AsksOnlyAboutTheResourceTheCallGoesTo()
    {
        var asked = new List<string>();

        ChoicesOf(Auto).Effective("bff", name =>
        {
            asked.Add(name);

            return true;
        });

        Assert.Equal(["bff"], asked);
    }

    [Fact]
    public void Resolve_KeepsAFixedDefaultWhateverRuns()
    {
        var pinned = new TargetManifest { Default = "dev", Options = new() { ["local"] = [], ["dev"] = [] } };

        Assert.Equal("dev", TargetChoices.Resolve(pinned, null, calledResourceStarted: true));
        Assert.Equal("dev", TargetChoices.Resolve(pinned, null, calledResourceStarted: false));
    }

    [Fact]
    public void Resolve_PicksLocalOrTheFirstOptionWithoutADefault()
    {
        var withLocal = new TargetManifest { Options = new() { ["dev"] = [], ["local"] = [] } };
        var withoutLocal = new TargetManifest { Options = new() { ["stage"] = [], ["dev"] = [] } };

        Assert.Equal("local", TargetChoices.Resolve(withLocal, null, calledResourceStarted: false));
        Assert.Equal("stage", TargetChoices.Resolve(withoutLocal, null, calledResourceStarted: true));
    }

    [Fact]
    public void Resolve_StaysLocalWhenAutoHasOnlyTheLocalOption()
    {
        var onlyLocal = new TargetManifest { Default = TargetManifest.AutoDefault, Options = new() { ["local"] = [] } };

        Assert.Equal("local", TargetChoices.Resolve(onlyLocal, null, calledResourceStarted: false));
    }

    [Fact]
    public void EffectiveAll_ListsEveryDependencyOfTheResource()
    {
        var choices = new TargetChoices(new Dictionary<string, TargetManifest> { ["bff"] = Auto, ["patients"] = Auto });

        var all = choices.EffectiveAll(name => name == "bff");

        Assert.Equal("local", all["bff"]);
        Assert.Equal("dev", all["patients"]);
    }
}
