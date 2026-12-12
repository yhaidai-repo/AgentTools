using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.ImportSources;
using PowerLoom.Features.ImportSources.Models;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Status.Probes;

// Reads each vault's settings rows as the libraries wrote them.
public sealed class VaultStatusProbe(PowerLoomDbContext db)
{
    private const string ImportStatusKey = "importStatus";

    public async Task<List<VaultStatus>> ReadAsync(CancellationToken cancellation)
    {
        var names = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).OrderBy(vault => vault.Name).Select(vault => vault.Name).ToListAsync(cancellation);
        var settings = await VaultSettingRows.ReadAsync(db, names, [VaultAdo.Key, ImportStatusKey], cancellation);
        var lastPbis = await LastPbiSyncsAsync(names, cancellation);
        var lastPrs = await LastPullRequestSyncsAsync(names, cancellation);

        return names.Select(name => StatusOf(name, settings, lastPbis, lastPrs)).ToList();
    }

    private static VaultStatus StatusOf(string vault, Dictionary<string, string> settings, Dictionary<string, DateTime> lastPbis, Dictionary<string, DateTime> lastPrs)
    {
        var (enabled, configured) = VaultAdo.Parse(VaultSettingRows.Raw(settings, vault, VaultAdo.Key));
        var import = VaultSettingRows.Parse<ImportRunStatus>(settings, vault, ImportStatusKey);

        return new VaultStatus(vault, enabled, configured, SyncedAt(lastPbis, vault), SyncedAt(lastPrs, vault), import?.Configured ?? false, import?.CheckedAt);
    }

    private Task<Dictionary<string, DateTime>> LastPbiSyncsAsync(List<string> vaults, CancellationToken cancellation)
    {
        return db.WorkItems.AsNoTracking().Where(item => vaults.Contains(item.Vault)).GroupBy(item => item.Vault).Select(group => new { Vault = group.Key, At = group.Max(item => item.SyncedAt) })
            .ToDictionaryAsync(row => row.Vault, row => row.At, cancellation);
    }

    private Task<Dictionary<string, DateTime>> LastPullRequestSyncsAsync(List<string> vaults, CancellationToken cancellation)
    {
        return db.PullRequests.AsNoTracking().Where(pr => vaults.Contains(pr.Vault)).GroupBy(pr => pr.Vault).Select(group => new { Vault = group.Key, At = group.Max(pr => pr.SyncedAt) })
            .ToDictionaryAsync(row => row.Vault, row => row.At, cancellation);
    }

    private static DateTimeOffset? SyncedAt(Dictionary<string, DateTime> syncs, string vault) => syncs.TryGetValue(vault, out var time) ? new DateTimeOffset(DateTime.SpecifyKind(time, DateTimeKind.Utc)) : null;
}
