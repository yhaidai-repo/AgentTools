using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Status.Probes;

// The saved JSON of several settings of several vaults in one query, by config key (VaultSettings.KeyOf); a setting never saved has no entry.
public static class VaultSettingRows
{
    public static Task<Dictionary<string, string>> ReadAsync(PowerLoomDbContext db, IEnumerable<string> vaults, IReadOnlyCollection<string> settings, CancellationToken cancellation)
    {
        var keys = vaults.SelectMany(vault => settings.Select(setting => VaultSettings.KeyOf(vault, setting))).ToList();

        return db.Configs.AsNoTracking().Where(row => keys.Contains(row.Key)).ToDictionaryAsync(row => row.Key, row => row.Value, cancellation);
    }

    public static string? Raw(Dictionary<string, string> rows, string vault, string setting) => rows.GetValueOrDefault(VaultSettings.KeyOf(vault, setting));

    public static T? Parse<T>(Dictionary<string, string> rows, string vault, string setting)
        where T : class
    {
        var json = Raw(rows, vault, setting);

        return json is null ? null : GlobalSettings.Parse<T>(json);
    }
}
