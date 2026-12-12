using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Status.Probes;

// Each vault's artefact cleanup: its mode (dry run or deleting) and the last report.
public sealed class CleanupStatusProbe(PowerLoomDbContext db)
{
    public async Task<List<CleanupStatus>> ReadAsync(CancellationToken cancellation)
    {
        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).OrderBy(vault => vault.Name).Select(vault => vault.Name).ToListAsync(cancellation);
        var rows = await VaultSettingRows.ReadAsync(db, vaults, [CleanupSettingsStore.SettingsKey, CleanupSettingsStore.ReportKey], cancellation);

        return vaults.Select(vault => StatusOf(vault, rows)).ToList();
    }

    private static CleanupStatus StatusOf(string vault, Dictionary<string, string> rows)
    {
        var settings = VaultSettingRows.Parse<CleanupSettings>(rows, vault, CleanupSettingsStore.SettingsKey) ?? new CleanupSettings();

        return new CleanupStatus(vault, settings.DryRun, VaultSettingRows.Parse<CleanupReport>(rows, vault, CleanupSettingsStore.ReportKey));
    }
}
