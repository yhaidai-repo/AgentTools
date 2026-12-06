using PowerLoom.DevHubIntegration.Features.LocalBranches.Models;
using PowerLoom.DevHubIntegration.Settings;
using PowerLoom.DevHubIntegration.Settings.Models;
using PowerLoom.Infrastructure.LocalBranches;
using PowerLoom.Infrastructure.LocalBranches.Models;
using System.Net;
using System.Net.Http.Json;

namespace PowerLoom.DevHubIntegration.Features.LocalBranches;

// Asks the vault's DevHub whether a branch exists in the repo's checkout on the PC (GET /repos/branch).
public sealed class DevHubLocalBranches(DevHubSettingsStore store) : ILocalBranches
{
    public async Task<LocalBranchLookup> FindAsync(string vault, string repo, string branch, CancellationToken cancellation)
    {
        var settings = await store.ReadEffectiveAsync(vault, cancellation);

        if (!settings.IsUsable())
        {
            return LocalBranchLookup.Unreachable($"DevHub is off for {vault} (Settings → DevHub), so branches on this PC can't be seen.");
        }

        try
        {
            return await AskAsync(settings, repo, branch, cancellation);
        }
        catch (Exception error) when (DevHubRequests.IsUnreachable(error))
        {
            return LocalBranchLookup.Unreachable($"DevHub at {settings.Url} doesn't answer ({error.Message}); start it to use branches on this PC.");
        }
    }

    private static async Task<LocalBranchLookup> AskAsync(EffectiveDevHubSettings settings, string repo, string branch, CancellationToken cancellation)
    {
        using var response = await settings.GetAsync($"/repos/branch?repo={Uri.EscapeDataString(repo)}&branch={Uri.EscapeDataString(branch)}", cancellation);

        if (response.StatusCode == HttpStatusCode.NotFound)
            return LocalBranchLookup.Missing();

        if (!response.IsSuccessStatusCode)
            return LocalBranchLookup.Unreachable($"DevHub answered {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync(cancellation)}");

        var found = await response.Content.ReadFromJsonAsync<DevHubLocalBranch>(cancellation);

        return found is null ? LocalBranchLookup.Missing() : LocalBranchLookup.Found(found.Head);
    }
}
