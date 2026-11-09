using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Ado;

// The test vault's choice of who handles a sync (`vault:<name>:syncHandler:<sync>`); a test that sets it resets it, so the
// other tests meet the default (Management). The reset also forgets that the ADO Tasks were seeded.
internal static class SyncHandlerChoice
{
    public static async Task SetAsync(PowerLoomHost host, string sync, string handler)
    {
        using var scope = host.Host.Services.CreateScope();

        await VaultSyncHandlers.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, sync, handler, CancellationToken.None);
    }

    public static async Task ResetAsync(PowerLoomHost host)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foreach (var sync in new[] { SyncHandlerKinds.Ado, SyncHandlerKinds.PullRequests })
            await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, VaultSyncHandlers.SettingOf(sync), CancellationToken.None);

        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, NewTaskTriggers.SeededSetting, CancellationToken.None);
        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, NewPbiTriggers.SeededSetting, CancellationToken.None);
    }

    // The PBIs, bugs and sprint snapshots a test synced: a later Management sync would prepare the bugs among them, and another
    // test counts the sprint's snapshots.
    public static async Task ForgetPbisAsync(PowerLoomHost host, params int[] adoIds)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Bugs.Where(bug => adoIds.Contains(bug.WorkItemId) || adoIds.Contains(bug.PbiId)).ExecuteDeleteAsync();
        await db.SprintSnapshots.Where(row => adoIds.Contains(row.AdoId)).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => adoIds.Contains(item.AdoId)).ExecuteDeleteAsync();
    }
}
