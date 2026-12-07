using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Continue.Models;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Continue;

// The vaults the chosen chat app already set up (user decision 2026-11-11): the vaults dialog offers "Reconfigure with
// <agent>" on them and "Configure with <agent>" on the others. A set-up vault whose recorded setup version is older than
// the app's current one is offered "Configure again", so steps an update added reach this PC.
public sealed class SetUpVaults(PowerLoomDbContext db, ChatLaunchers launchers, VaultRoots roots)
{
    private const string Setting = "chatSetup";

    // The setup before versions were recorded.
    private const int UnrecordedVersion = 1;

    public async Task<SetUpVaultNames> NamesAsync(CancellationToken cancellation)
    {
        var launcher = await launchers.ChosenAsync(cancellation);

        if (launcher is null)
            return new SetUpVaultNames([], []);

        var vaults = await db.Vaults.AsNoTracking()
            .Where(vault => vault.RemovedAt == null)
            .OrderBy(vault => vault.Name)
            .Select(vault => new { vault.Name, Record = db.Configs.Where(row => row.Key == "vault:" + vault.Name + ":" + Setting).Select(row => row.Value).FirstOrDefault() })
            .ToListAsync(cancellation);
        var setUp = vaults.Where(vault => launcher.IsVaultSetUp(roots.RootOf(vault.Name))).ToList();
        var outdated = setUp.Where(vault => VersionIn(vault.Record, launcher) < launcher.SetupVersion);

        return new SetUpVaultNames(setUp.Select(vault => vault.Name).ToArray(), outdated.Select(vault => vault.Name).ToArray());
    }

    // The version a set-up vault's setup is at when it is behind; null when the chat should do the whole setup.
    public async Task<int?> OutdatedVersionAsync(string vault, IChatLauncher launcher, CancellationToken cancellation)
    {
        if (!launcher.IsVaultSetUp(roots.RootOf(vault)))
            return null;

        var version = VersionIn(await VaultSettings.ReadRawAsync(db, vault, Setting, cancellation), launcher);

        return version < launcher.SetupVersion ? version : null;
    }

    public async Task RecordAsync(string vault, IChatLauncher launcher, CancellationToken cancellation)
    {
        var record = await VaultSettings.ReadAsync<VaultSetupRecord>(db, vault, Setting, cancellation) ?? new VaultSetupRecord([]);

        record.Versions[launcher.Id] = launcher.SetupVersion;

        await VaultSettings.SaveAsync(db, vault, Setting, record, cancellation);
    }

    private static int VersionIn(string? record, IChatLauncher launcher)
    {
        var versions = record is null ? null : GlobalSettings.Parse<VaultSetupRecord>(record)?.Versions;

        return versions?.GetValueOrDefault(launcher.Id, UnrecordedVersion) ?? UnrecordedVersion;
    }
}
