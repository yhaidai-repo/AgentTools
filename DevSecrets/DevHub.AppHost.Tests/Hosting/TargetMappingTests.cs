using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Hosting;

// A map.json call to another resource becomes a switch command that exists only while two options exist.
public sealed class TargetMappingTests
{
    private const string Manifest = """
        {
          "project": "demo",
          "defaultEnvironment": "dev",
          "resources": {
            "api": { "type": "exe", "path": "api.exe", "configProjects": ["r/Api.csproj"] },
            "orders": { "type": "exe", "path": "orders.exe" }
          }
        }
        """;

    private const string Map = """
        { "projects": { "r/Api.csproj": { "OrdersUrl": "@orders.url", "Db": "api-db" } }, "repos": {} }
        """;

    private static HostedManifest Host(string? environment) =>
        HostedManifest.Create(Manifest, folder => folder.Write("map.json", Map), environment);

    private static IEnumerable<string> Commands(HostedManifest host, string resource) =>
        host.Builder.Resources.Single(candidate => candidate.Name == resource).Annotations.OfType<ResourceCommandAnnotation>().Select(command => command.Name);

    [Fact]
    public void AddManifest_GivesAResourceASwitchCommandPerCalledResource()
    {
        using var host = Host("dev");

        Assert.Contains("switch-orders", Commands(host, "api"));
        Assert.DoesNotContain("switch-orders", Commands(host, "orders"));
    }

    [Fact]
    public void AddManifest_HasNothingToSwitchWhenTheRunIsLocal()
    {
        using var host = Host("local");

        Assert.DoesNotContain("switch-orders", Commands(host, "api"));
    }

    [Fact]
    public void AddManifest_RegistersTheValuesOfBothOptions()
    {
        using var host = Host("dev");

        var names = host.Builder.Resources.OfType<ParameterResource>().Select(parameter => parameter.Name).Order();

        Assert.Equal(["value-dev-api-db", "value-dev-orders-url", "value-local-orders-url"], names);
    }
}
