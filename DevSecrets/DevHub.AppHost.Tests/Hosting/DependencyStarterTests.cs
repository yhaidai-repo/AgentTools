using DevHub.AppHost.Hosting;
using DevHub.AppHost.Tests.Support;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace DevHub.AppHost.Tests.Hosting;

public sealed class DependencyStarterTests
{
    [Fact]
    public void StoppedAmong_ListsTheDependenciesThatAreNotRunning()
    {
        var states = new Dictionary<string, string?>
        {
            ["cache"] = KnownResourceStates.NotStarted,
            ["broker"] = KnownResourceStates.Running,
            ["worker"] = KnownResourceStates.Exited,
            ["batch"] = KnownResourceStates.FailedToStart,
            ["done"] = KnownResourceStates.Finished,
            ["booting"] = KnownResourceStates.Starting,
            ["unknown"] = null,
        };

        var stopped = DependencyStarter.StoppedAmong(states.Keys, name => states[name]);

        Assert.Equal(["cache", "worker", "batch", "done"], stopped);
    }

    [Fact]
    public void AddManifest_StartsTheDependencyStarterOnlyWhenAResourceDependsOnAnother()
    {
        const string withDependency = """
            { "project": "demo", "resources": { "api": { "type": "exe", "path": "run.exe", "dependsOn": ["cache"] }, "cache": { "type": "exe", "path": "cache.exe" } } }
            """;
        const string without = """
            { "project": "demo", "resources": { "api": { "type": "exe", "path": "run.exe" } } }
            """;

        using var dependent = HostedManifest.Create(withDependency);
        using var alone = HostedManifest.Create(without);

        Assert.Single(StarterRegistrations(dependent));
        Assert.Empty(StarterRegistrations(alone));
    }

    // Aspire registers hosted services itself: those added by ManifestHost are the ones whose factory it compiled.
    private static IEnumerable<ServiceDescriptor> StarterRegistrations(HostedManifest host) =>
        host.Builder.Services.Where(service =>
            service.ServiceType == typeof(IHostedService)
            && service.ImplementationFactory?.Method.DeclaringType?.FullName?.StartsWith(typeof(ManifestHost).FullName!, StringComparison.Ordinal) == true);
}
