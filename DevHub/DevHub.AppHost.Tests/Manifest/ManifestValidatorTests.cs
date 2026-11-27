using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Tests.Manifest;

public sealed class ManifestValidatorTests
{
    private static ProjectManifest ManifestOf(params (string Name, ResourceManifest Resource)[] resources) =>
        new()
        {
            Project = "demo",
            Repos = new() { ["repo"] = "." },
            Hooks = new() { ["known"] = new HookDefinition { Command = "pwsh", Reads = [] } },
            Resources = resources.ToDictionary(resource => resource.Name, resource => resource.Resource),
        };

    private static ResourceManifest Dotnet(Func<ResourceManifest, ResourceManifest>? change = null)
    {
        var resource = new ResourceManifest { Type = ResourceType.Dotnet, Path = "Api.csproj" };

        return change is null ? resource : change(resource);
    }

    private static IReadOnlyList<string> Problems(params (string Name, ResourceManifest Resource)[] resources) =>
        ManifestValidator.Validate(ManifestOf(resources));

    [Fact]
    public void Validate_AcceptsAWellFormedManifest()
    {
        Assert.Empty(Problems(("api", Dotnet())));
    }

    [Fact]
    public void Validate_RefusesAHealthPathWithoutAnEndpoint()
    {
        var problems = Problems(("api", Dotnet(resource => resource with { Health = new HealthManifest { Url = "/health" } })));

        Assert.Contains(problems, problem => problem.Contains("needs a 'port' or a 'launchProfile'"));
    }

    [Fact]
    public void Validate_RefusesAHealthPathCombinedWithAnotherCondition()
    {
        var problems = Problems(("api", Dotnet(resource => resource with { Port = 5000, Health = new HealthManifest { Url = "/health", Log = "started" } })));

        Assert.Contains(problems, problem => problem.Contains("cannot be combined"));
    }

    [Fact]
    public void Validate_AcceptsAFullUrlCombinedWithAProcess()
    {
        var health = new HealthManifest { Url = "https://localhost:7000", AnyResponse = true, Process = "Runner" };

        Assert.Empty(Problems(("api", Dotnet(resource => resource with { Health = health }))));
    }

    [Fact]
    public void Validate_RefusesTwoResourcesOnOnePort()
    {
        var problems = Problems(
            ("one", Dotnet(resource => resource with { Port = 6000 })),
            ("two", Dotnet(resource => resource with { ExtraPorts = new() { ["x"] = new PortMapping { Port = 6000 } }, Type = ResourceType.Container })));

        Assert.Contains(problems, problem => problem.Contains("Port 6000") && problem.Contains("'one'") && problem.Contains("'two'"));
    }

    [Fact]
    public void Validate_RefusesAnUnknownDependencyAndASelfDependency()
    {
        var problems = Problems(("api", Dotnet(resource => resource with { DependsOn = ["ghost", "api"] })));

        Assert.Contains(problems, problem => problem.Contains("'ghost'"));
        Assert.Contains(problems, problem => problem.Contains("cannot depend on itself"));
    }

    [Fact]
    public void Validate_AcceptsAConfigurationOnlyResourceButNotADependencyOnIt()
    {
        var configured = new ResourceManifest { ConfigProjects = ["r/Api.csproj"] };

        Assert.Empty(Problems(("configured", configured)));

        var problems = Problems(("configured", configured), ("api", Dotnet(resource => resource with { DependsOn = ["configured"] })));

        Assert.Contains(problems, problem => problem.Contains("that can be started"));
    }

    [Fact]
    public void Validate_RefusesAResourceThatNeitherStartsNorConfiguresAnything()
    {
        var problems = Problems(("empty", new ResourceManifest()));

        Assert.Contains(problems, problem => problem.Contains("neither a 'path'"));
    }

    [Fact]
    public void Validate_RefusesAnUnknownHook()
    {
        var hooks = new ResourceHooks { BeforeStart = [new HookReference { Name = "known" }], AfterStop = [new HookReference { Name = "unknown" }] };

        var problems = Problems(("api", Dotnet(resource => resource with { Hooks = hooks })));

        Assert.Single(problems);
        Assert.Contains("hook 'unknown'", problems[0]);
    }

    [Fact]
    public void Validate_RefusesAHookWithoutReadsAsTheOldLayout()
    {
        var manifest = new ProjectManifest
        {
            Project = "demo",
            Hooks = new() { ["old"] = new HookDefinition { Command = "pwsh" }, ["new"] = new HookDefinition { Command = "pwsh", Reads = [] }, ["empty"] = null! },
        };

        var problems = ManifestValidator.Validate(manifest);

        var layout = Assert.Single(problems, problem => problem.Contains("old DevHub layout"));
        Assert.Contains("'old', 'empty'", layout);
        Assert.Contains("manifest.stage4.json", layout);
        Assert.DoesNotContain("'new'", layout);
    }

    [Fact]
    public void Validate_KeepsContainerFieldsOutOfOtherTypes()
    {
        var mount = new MountManifest { Source = "a", Target = "/a" };

        var problems = Problems(("api", Dotnet(resource => resource with { Mounts = [mount], LaunchProfile = "https" })));

        Assert.DoesNotContain(problems, problem => problem.Contains("launchProfile"));
        Assert.Contains(problems, problem => problem.Contains("for container resources"));
    }

    [Fact]
    public void Validate_RefusesALaunchProfileOutsideDotnet()
    {
        var problems = Problems(("web", Dotnet(resource => resource with { Type = ResourceType.Node, LaunchProfile = "https" })));

        Assert.Contains(problems, problem => problem.Contains("'launchProfile' is for dotnet"));
    }

    [Fact]
    public void Validate_RefusesATargetDefaultThatIsNoOption()
    {
        var target = new TargetManifest { Default = "nowhere", Options = new() { ["local"] = [] } };

        var problems = Problems(("api", Dotnet(resource => resource with { Targets = new() { ["orders"] = target } })));

        Assert.Contains(problems, problem => problem.Contains("default 'nowhere'"));
    }

    [Fact]
    public void Validate_AcceptsTheAutoDefaultOfATarget()
    {
        var target = new TargetManifest { Default = TargetManifest.AutoDefault, Options = new() { ["local"] = [], ["dev"] = [] } };

        Assert.Empty(Problems(("api", Dotnet(resource => resource with { Targets = new() { ["orders"] = target } }))));
    }

    [Theory]
    [InlineData("/health", true)]
    [InlineData("https://localhost/health", false)]
    [InlineData(null, false)]
    public void IsPath_TellsAPathFromAFullUrl(string? url, bool expected)
    {
        Assert.Equal(expected, ManifestValidator.IsPath(url));
    }
}
