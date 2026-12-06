using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using PowerLoom.DevHubIntegration.Features.LocalBranches;
using PowerLoom.DevHubIntegration.Settings;
using PowerLoom.Infrastructure.LocalBranches.Models;

namespace PowerLoom.Api.Tests.DevHub;

[Collection(PowerLoomCollection.Name)]
public sealed class DevHubLocalBranchesTests(PowerLoomHost host)
{
    private const string DevHubPath = $"/api/vaults/{PowerLoomHost.Vault}/devhub";

    [Fact]
    public async Task A_branch_is_found_or_missing_as_DevHub_says()
    {
        await using var devHub = await FakeDevHub.StartAsync();

        await SaveDevHubAsync(true, devHub.Urls.Single());

        var found = await FindAsync("main");
        var missing = await FindAsync("gone");

        Assert.Equal(LocalBranchLookup.Found(FakeDevHub.Head), found);
        Assert.Equal(LocalBranchLookup.Missing(), missing);
    }

    [Fact]
    public async Task With_DevHub_off_nothing_is_known()
    {
        await SaveDevHubAsync(false, "http://127.0.0.1:1");

        var lookup = await FindAsync("main");

        Assert.False(lookup.Reachable);
        Assert.Contains("DevHub is off", lookup.Problem);
    }

    private Task SaveDevHubAsync(bool enabled, string url) => host.Host.PutJson(new SaveDevHubRequest(enabled, url, FakeDevHub.Token), DevHubPath).Receive<DevHubSummary>();

    private async Task<LocalBranchLookup> FindAsync(string branch)
    {
        using var scope = host.Host.Services.CreateScope();

        var branches = new DevHubLocalBranches(scope.ServiceProvider.GetRequiredService<DevHubSettingsStore>());

        return await branches.FindAsync(PowerLoomHost.Vault, "AgentTools", branch, CancellationToken.None);
    }
}
