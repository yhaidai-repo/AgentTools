using Microsoft.EntityFrameworkCore;
using PowerLoom.GitHubIntegration.Features.SyncPullRequests;
using PowerLoom.GitHubIntegration.Features.SyncRepositories;
using PowerLoom.GitHubIntegration.Settings;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.GitHubIntegration.Scheduling;

// The per-vault GitHub schedules for the vaults whose GitHub is on: the repo catalog hourly (new repos show up), and the
// pull request check on the Pull requests card's cron while that card is on (shared with Azure DevOps). A removed vault has none.
// The vaults and their saved settings are read in two queries, whatever the number of vaults.
public sealed class GitHubCronSource(IServiceScopeFactory scopes) : ICronSource
{
    private const string RepositoriesCron = "23 * * * *";

    private static readonly string[] SettingNames = [GitHubSettingsStore.StoredKey, PullRequestSettings.Key];

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).Select(vault => new { vault.Name, vault.Features }).ToListAsync(cancellation);
        var settings = await VaultSettings.ReadManyRawAsync(db, vaults.Select(vault => vault.Name), SettingNames, cancellation);

        return vaults.SelectMany(vault => EntriesOf(vault.Name, vault.Features, settings)).ToList();
    }

    private static IEnumerable<CronEntry> EntriesOf(string vault, string features, IReadOnlyDictionary<string, string> settings)
    {
        var github = VaultSettings.ParseOf<GitHubSettings>(settings, vault, GitHubSettingsStore.StoredKey) ?? new GitHubSettings();

        if (!github.IsActive)
            yield break;

        yield return new CronEntry($"github-repositories:{vault}", RepositoriesCron, new SyncGitHubRepositories(vault), Vault: vault);

        if (VaultFeatures.IsOn(features, VaultFeatures.PullRequests))
        {
            var pullRequests = VaultSettings.ParseOf<PullRequestSettings>(settings, vault, PullRequestSettings.Key) ?? new PullRequestSettings();

            yield return new CronEntry($"github-pull-requests:{vault}", pullRequests.Cron, new SyncGitHubPullRequests(vault), Vault: vault);
        }
    }
}
