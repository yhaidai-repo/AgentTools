using Microsoft.EntityFrameworkCore;

namespace PowerLoom.Persistence.Settings;

// PowerLoom's `config` table: one JSON value per key. Settings are per vault (user decision 2026-10-05): the key is
// `vault:<name>:<setting>`; the JSON keeps the camelCase names the TypeScript side reads.
public static class VaultSettings
{
    public static string KeyOf(string vault, string setting) => $"vault:{vault}:{setting}";

    public static Task<T?> ReadAsync<T>(PowerLoomDbContext db, string vault, string setting, CancellationToken cancellation)
        where T : class
    {
        return GlobalSettings.ReadAsync<T>(db, KeyOf(vault, setting), cancellation);
    }

    // The saved values of several settings of several vaults in one query, by their full key (KeyOf).
    public static async Task<Dictionary<string, string>> ReadManyRawAsync(PowerLoomDbContext db, IEnumerable<string> vaults, IEnumerable<string> settings, CancellationToken cancellation)
    {
        var keys = vaults.SelectMany(vault => settings.Select(setting => KeyOf(vault, setting))).ToList();

        return await db.Configs.AsNoTracking().Where(row => keys.Contains(row.Key)).ToDictionaryAsync(row => row.Key, row => row.Value, cancellation);
    }

    public static T? ParseOf<T>(IReadOnlyDictionary<string, string> rows, string vault, string setting)
        where T : class
    {
        return rows.TryGetValue(KeyOf(vault, setting), out var value) ? GlobalSettings.Parse<T>(value) : null;
    }

    public static Task<string?> ReadRawAsync(PowerLoomDbContext db, string vault, string setting, CancellationToken cancellation)
    {
        return GlobalSettings.ReadRawAsync(db, KeyOf(vault, setting), cancellation);
    }

    public static Task SaveAsync<T>(PowerLoomDbContext db, string vault, string setting, T value, CancellationToken cancellation)
    {
        return GlobalSettings.SaveAsync(db, KeyOf(vault, setting), value, cancellation);
    }

    public static Task SaveIfAbsentAsync<T>(PowerLoomDbContext db, string vault, string setting, T value, CancellationToken cancellation)
    {
        return GlobalSettings.SaveIfAbsentAsync(db, KeyOf(vault, setting), value, cancellation);
    }

    public static Task DeleteAsync(PowerLoomDbContext db, string vault, string setting, CancellationToken cancellation)
    {
        return GlobalSettings.DeleteAsync(db, KeyOf(vault, setting), cancellation);
    }
}
