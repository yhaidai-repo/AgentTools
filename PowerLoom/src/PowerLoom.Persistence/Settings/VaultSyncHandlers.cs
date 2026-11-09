using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace PowerLoom.Persistence.Settings;

// The vault's `syncHandler:ado` and `syncHandler:pr` settings (keys `vault:<name>:syncHandler:<sync>`, a JSON string); a
// vault that never chose is handled by Management. The TypeScript side reads the same keys (packages/core syncHandlers).
public static class VaultSyncHandlers
{
    public static string SettingOf(string sync) => $"syncHandler:{sync}";

    public static async Task<string> ReadAsync(PowerLoomDbContext db, string vault, string sync, CancellationToken cancellation)
    {
        var handler = await VaultSettings.ReadAsync<string>(db, vault, SettingOf(sync), cancellation);

        return SyncHandlerKinds.IsHandler(handler) ? handler! : SyncHandlerKinds.Management;
    }

    public static async Task<bool> IsFlowAsync(PowerLoomDbContext db, string vault, string sync, CancellationToken cancellation)
    {
        return await ReadAsync(db, vault, sync, cancellation) == SyncHandlerKinds.Flow;
    }

    // The vaults among `vaults` whose `sync` Flow handles, in one query.
    public static async Task<HashSet<string>> FlowVaultsAsync(PowerLoomDbContext db, IEnumerable<string> vaults, string sync, CancellationToken cancellation)
    {
        var keys = vaults.Distinct().ToDictionary(vault => VaultSettings.KeyOf(vault, SettingOf(sync)));
        var stored = await db.Configs.AsNoTracking().Where(row => keys.Keys.Contains(row.Key)).Select(row => new { row.Key, row.Value }).ToListAsync(cancellation);

        return stored.Where(row => JsonSerializer.Deserialize<string>(row.Value) == SyncHandlerKinds.Flow).Select(row => keys[row.Key]).ToHashSet();
    }

    public static Task SaveAsync(PowerLoomDbContext db, string vault, string sync, string handler, CancellationToken cancellation)
    {
        return VaultSettings.SaveAsync(db, vault, SettingOf(sync), handler, cancellation);
    }
}
