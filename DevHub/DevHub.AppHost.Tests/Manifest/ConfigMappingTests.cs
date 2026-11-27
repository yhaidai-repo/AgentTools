using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Tests.Manifest;

public sealed class ConfigMappingTests
{
    private static readonly IReadOnlySet<string> Resources = new HashSet<string> { "api", "orders", "catalog" };

    private static MapFile Map(params (string Project, string Key, string Raw)[] settings) =>
        new()
        {
            Projects = settings
                .GroupBy(setting => setting.Project)
                .ToDictionary(project => project.Key, project => project.ToDictionary(setting => setting.Key, setting => setting.Raw)),
        };

    private static ResourceManifest ResourceOf(params string[] projects) => new() { ConfigProjects = projects };

    [Fact]
    public void Apply_ReadsAValueNameFromTheRunsEnvironment()
    {
        var map = Map(("r/Api.csproj", "ConnectionStrings:db", "api-db"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "dev");

        Assert.Equal("@values:api-db", resource.Env["ConnectionStrings__db"]);
        Assert.Empty(resource.Targets);
    }

    [Fact]
    public void Apply_TurnsACallToAnotherResourceIntoATargetWithTwoOptions()
    {
        var map = Map(
            ("r/Api.csproj", "services:orders:https:0", "@orders.url"),
            ("r/Api.csproj", "OrdersApiKey", "@orders.key"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "dev");

        var target = resource.Targets["orders"];

        Assert.Equal(TargetManifest.AutoDefault, target.Default);
        Assert.Equal("@values:local:orders-url", target.Options["local"]["services__orders__https__0"]);
        Assert.Equal("@values:orders-url", target.Options["dev"]["services__orders__https__0"]);
        Assert.Equal("@values:orders-key", target.Options["dev"]["OrdersApiKey"]);
        Assert.Empty(resource.Env);
    }

    [Fact]
    public void Apply_FollowsWhatRunsForEveryCallWhetherOrNotItIsADependency()
    {
        var map = Map(("r/Api.csproj", "OrdersUrl", "@orders.url"), ("r/Api.csproj", "CatalogUrl", "@catalog.url"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj") with { DependsOn = ["orders"] }, map, Resources, "dev");

        Assert.Equal(TargetManifest.AutoDefault, resource.Targets["orders"].Default);
        Assert.Equal(TargetManifest.AutoDefault, resource.Targets["catalog"].Default);
        Assert.Equal(2, resource.Targets["orders"].Options.Count);
    }

    [Fact]
    public void Apply_KeepsTheInstanceOfACall()
    {
        var map = Map(("r/Api.csproj", "Second", "@orders.url-2"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "dev");

        Assert.Equal("@values:orders-url-2", resource.Targets["orders"].Options["dev"]["Second"]);
    }

    [Fact]
    public void Apply_GivesALocalRunOneOptionOnly()
    {
        var map = Map(("r/Api.csproj", "OrdersUrl", "@orders.url"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "local");

        var target = resource.Targets["orders"];

        Assert.Equal("local", target.Default);
        Assert.Equal(["local"], target.Options.Keys);
    }

    [Fact]
    public void Apply_ReadsTheResourcesOwnLinkFromTheLocalValues()
    {
        var map = Map(("r/Api.csproj", "parameters:api-key", "@api.key"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "dev");

        Assert.Equal("@values:local:api-key", resource.Env["parameters__api-key"]);
        Assert.Empty(resource.Targets);
    }

    [Fact]
    public void Apply_MergesTheProjectsOfOneResourceIntoOneEnvironment()
    {
        var map = Map(
            ("r/Api.csproj", "Shared", "shared"),
            ("r/Host.csproj", "Shared", "shared"),
            ("r/Host.csproj", "OnlyHost", "host-value"));

        var resource = ConfigMapping.Apply("api", ResourceOf("r/Api.csproj", "r/Host.csproj"), map, Resources, "dev");

        Assert.Equal(2, resource.Env.Count);
    }

    [Fact]
    public void Apply_RefusesTwoProjectsThatReadDifferentThingsIntoOneVariable()
    {
        var map = Map(
            ("r/Api.csproj", "Shared", "one"),
            ("r/Host.csproj", "Shared", "two"));

        var exception = Assert.Throws<InvalidOperationException>(
            () => ConfigMapping.Apply("api", ResourceOf("r/Api.csproj", "r/Host.csproj"), map, Resources, "dev"));

        Assert.Contains("differs from another project", exception.Message);
    }

    [Fact]
    public void Apply_RefusesACallToAnUnknownResource()
    {
        var map = Map(("r/Api.csproj", "Key", "@ghost.url"));

        var exception = Assert.Throws<InvalidOperationException>(
            () => ConfigMapping.Apply("api", ResourceOf("r/Api.csproj"), map, Resources, "dev"));

        Assert.Contains("'ghost'", exception.Message);
    }

    [Fact]
    public void Apply_RefusesAProjectThatIsNotInMapJson()
    {
        var exception = Assert.Throws<InvalidOperationException>(
            () => ConfigMapping.Apply("api", ResourceOf("r/Missing.csproj"), new MapFile(), Resources, "dev"));

        Assert.Contains("not in map.json", exception.Message);
    }

    [Fact]
    public void Apply_LetsTheManifestOverrideMappedEnvironmentAndTargets()
    {
        var map = Map(
            ("r/Api.csproj", "Own", "mapped"),
            ("r/Api.csproj", "OrdersUrl", "@orders.url"));

        var explicitTarget = new TargetManifest { Default = "pinned", Options = new() { ["pinned"] = [] } };

        var resource = ConfigMapping.Apply(
            "api",
            ResourceOf("r/Api.csproj") with
            {
                Env = new() { ["Own"] = "fixed" },
                Targets = new() { ["orders"] = explicitTarget },
            },
            map,
            Resources,
            "dev");

        Assert.Equal("fixed", resource.Env["Own"]);
        Assert.Same(explicitTarget, resource.Targets["orders"]);
    }

    [Fact]
    public void Apply_LeavesAResourceWithoutConfigurationProjectsAlone()
    {
        var original = new ResourceManifest { Env = new() { ["A"] = "1" } };

        Assert.Same(original, ConfigMapping.Apply("api", original, new MapFile(), Resources, "dev"));
    }

    [Theory]
    [InlineData("ConnectionStrings:db", "ConnectionStrings__db")]
    [InlineData("EventBus:EnvPrefix", "EventBus__EnvPrefix")]
    [InlineData("Plain", "Plain")]
    public void ToVariable_NestsWithDoubleUnderscores(string key, string expected)
    {
        Assert.Equal(expected, ConfigMapping.ToVariable(key));
    }
}
