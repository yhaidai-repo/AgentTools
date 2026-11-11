using Microsoft.EntityFrameworkCore;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Continue;

// The vaults the chosen chat app already set up (user decision 2026-11-11): the vaults dialog offers "Reconfigure with
// <agent>" on them and "Configure with <agent>" on the others. One query for the names, then one file check each.
public sealed class SetUpVaults(PowerLoomDbContext db, ChatLaunchers launchers, VaultRoots roots)
{
    public async Task<string[]> NamesAsync(CancellationToken cancellation)
    {
        var launcher = await launchers.ChosenAsync(cancellation);

        if (launcher is null)
            return [];

        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).OrderBy(vault => vault.Name).Select(vault => vault.Name).ToListAsync(cancellation);

        return vaults.Where(vault => launcher.IsVaultSetUp(roots.RootOf(vault))).ToArray();
    }
}
