using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.AdoIntegration.Scheduling;

// The per-vault ADO schedules as the vaults' features say (user decision 2026-10-05): the PBI sync and the
// pull request check, each with the cron from its settings, for the vaults whose integration is on. A removed vault has none.
// The vaults and their saved settings are read in two queries, whatever the number of vaults.
public sealed class AdoCronSource(IServiceScopeFactory scopes) : ICronSource
{
    private static readonly string[] SettingNames = [AdoSettingsStore.AdoKey, AdoSettingsStore.SyncKey, PullRequestSettings.Key];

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
        var ado = VaultSettings.ParseOf<AdoSettings>(settings, vault, AdoSettingsStore.AdoKey);

        if (ado is null || !ado.IsActive)
            yield break;

        if (VaultFeatures.IsOn(features, VaultFeatures.AdoSync))
        {
            var sync = VaultSettings.ParseOf<SyncSettings>(settings, vault, AdoSettingsStore.SyncKey) ?? new SyncSettings();

            yield return new CronEntry($"sync:{vault}", sync.Cron, new SyncPbis(vault, null), Vault: vault);
        }

        if (VaultFeatures.IsOn(features, VaultFeatures.PullRequests))
        {
            var pullRequests = VaultSettings.ParseOf<PullRequestSettings>(settings, vault, PullRequestSettings.Key) ?? new PullRequestSettings();

            yield return new CronEntry($"pull-requests:{vault}", pullRequests.Cron, new SyncPullRequests(vault), Vault: vault);
        }
    }
}
