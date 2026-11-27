using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Tests.Hosting;

// The order is the old runner's: patch the source, build, start. A hook that needs the build output runs after it.
public sealed class StartPlanTests
{
    private static HookReference Hook(string name) => new() { Name = name };

    private static ResourceManifest Resource(Func<ResourceManifest, ResourceManifest>? change = null)
    {
        var resource = new ResourceManifest
        {
            Type = ResourceType.Dotnet,
            Path = "Api.csproj",
            RequiresEnv = new() { ["MODE"] = "demo" },
            Hooks = new ResourceHooks
            {
                BeforeBuild = [Hook("use-patches"), Hook("record-source")],
                BeforeStart = [Hook("check-source"), Hook("worker-config")],
            },
        };

        return change is null ? resource : change(resource);
    }

    private static string[] Describe(IEnumerable<StartStep> steps) =>
        [.. steps.Select(step => step.Hook is null ? step.Kind.ToString() : $"{step.Kind}:{step.Hook.Name}")];

    [Fact]
    public void For_PatchesAndRecordsTheSourceBeforeTheBuildAndChecksItAfter()
    {
        var plan = Describe(StartPlan.For(Resource()));

        Assert.Equal(
            [
                "CheckPaths",
                "RequireEnvironment",
                "Hook:use-patches",
                "Hook:record-source",
                "Build",
                "Hook:check-source",
                "Hook:worker-config",
            ],
            plan);
    }

    [Fact]
    public void For_LeavesOutTheEnvironmentCheckWhenNothingIsRequired()
    {
        var plan = Describe(StartPlan.For(Resource(resource => resource with { RequiresEnv = [] })));

        Assert.DoesNotContain("RequireEnvironment", plan);
        Assert.Equal("CheckPaths", plan[0]);
    }

    [Theory]
    [InlineData("Node", true)]
    [InlineData("Exe", true)]
    [InlineData("Dotnet", false)]
    public void For_LeavesOutTheBuildOfAnythingButADotnetResourceThatAsksForIt(string type, bool build)
    {
        var plan = Describe(StartPlan.For(Resource(resource => resource with { Type = Enum.Parse<ResourceType>(type), Build = build })));

        Assert.DoesNotContain("Build", plan);
    }

    [Fact]
    public async Task RunAsync_RunsTheStepsInOrderAndStopsAtTheFirstFailure()
    {
        var seen = new List<string>();

        var failure = await Assert.ThrowsAsync<InvalidOperationException>(() => StartSequence.RunAsync(
            StartPlan.For(Resource()),
            step =>
            {
                seen.Add(step.Hook?.Name ?? step.Kind.ToString());

                return step.Kind == StartStepKind.Build ? Task.FromException(new InvalidOperationException("build failed")) : Task.CompletedTask;
            }));

        Assert.Equal("build failed", failure.Message);
        Assert.Equal(["CheckPaths", "RequireEnvironment", "use-patches", "record-source", "Build"], seen);
    }
}
