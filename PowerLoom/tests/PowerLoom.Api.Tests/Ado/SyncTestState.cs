using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Ado;

// What a sync test leaves in the test vault: the flag that its PBIs were seeded for `ado.newPbi` (the first run of a vault only seeds),
// and the PBIs, bugs and sprint snapshots it synced. A test that depends on either cleans up after itself, so the other tests meet a
// vault that was never synced.
internal static class SyncTestState
{
    public static async Task ResetAsync(PowerLoomHost host)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, NewPbiTriggers.SeededSetting, CancellationToken.None);
    }

    // The PBIs, bugs and sprint snapshots a test synced: a later sync would raise the bugs among them again, and another test counts
    // the sprint's snapshots.
    public static async Task ForgetPbisAsync(PowerLoomHost host, params int[] adoIds)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Bugs.Where(bug => adoIds.Contains(bug.WorkItemId) || adoIds.Contains(bug.PbiId)).ExecuteDeleteAsync();
        await db.SprintSnapshots.Where(row => adoIds.Contains(row.AdoId)).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => adoIds.Contains(item.AdoId)).ExecuteDeleteAsync();
    }
}
