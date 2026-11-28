using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.MailIntegration.Settings;

// The vault's mail settings (key `mail`). Every change goes through UpdateAsync: it reads the value, applies the change and writes it only if
// the value is still the one it read (one conditional update), else it reads again. So a token rotation never overwrites an edit or brings a
// removed mailbox back, and two sign-ins started at once both survive.
public sealed class MailSettingsStore(PowerLoomDbContext db)
{
    private const string StoredKey = "mail";
    private const int MaxAttempts = 8;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // A value from before the link job is saved with it on its first read; of reads at the same time only one writes, the others find it saved.
    public async Task<MailSettings> ReadAsync(string vault, CancellationToken cancellation)
    {
        var (settings, isMigrated) = Parse(await VaultSettings.ReadRawAsync(db, vault, StoredKey, cancellation));

        if (!isMigrated)
            return settings;

        return await ApplyAsync(vault, (current, isStillUnsaved) => (current, isStillUnsaved), cancellation);
    }

    // The mail settings of every vault that has some and wasn't removed, by vault name, in one query.
    public async Task<List<VaultMailSettings>> OfAllVaultsAsync(CancellationToken cancellation)
    {
        var rows = await db.Vaults.AsNoTracking()
            .Where(vault => vault.RemovedAt == null)
            .Join(db.Configs.AsNoTracking(), vault => "vault:" + vault.Name + ":" + StoredKey, config => config.Key, (vault, config) => new { vault.Name, config.Value })
            .OrderBy(row => row.Name)
            .ToListAsync(cancellation);

        return rows.Select(row => new VaultMailSettings(row.Name, Parse(row.Value).Settings)).ToList();
    }

    /// <summary>Applies <paramref name="change"/> to the current settings; it says whether they were changed (<c>Save</c>). Runs again on a concurrent change.</summary>
    public Task<T> UpdateAsync<T>(string vault, Func<MailSettings, (T Result, bool Save)> change, CancellationToken cancellation)
    {
        return ApplyAsync(vault, (settings, _) => change(settings), cancellation);
    }

    // `change` also gets whether the value it is given was just moved over from the old per-mailbox lists and is not saved like that yet.
    private async Task<T> ApplyAsync<T>(string vault, Func<MailSettings, bool, (T Result, bool Save)> change, CancellationToken cancellation)
    {
        var key = VaultSettings.KeyOf(vault, StoredKey);

        for (var attempt = 0; attempt < MaxAttempts; attempt++)
        {
            var current = await db.Configs.AsNoTracking().Where(row => row.Key == key).Select(row => row.Value).SingleOrDefaultAsync(cancellation);
            var (settings, isMigrated) = Parse(current);
            var (result, save) = change(settings, isMigrated);

            if (!save || await TrySaveAsync(key, current, settings, cancellation))
                return result;
        }

        throw new InvalidOperationException("The mail settings changed too often at the same time; try again.");
    }

    // The link job is filled here, from the old per-mailbox lists, before any change can be saved: the model no longer has those lists, so a
    // save would drop them. No value, or a stored JSON null, has nothing to move.
    private static (MailSettings Settings, bool IsMigrated) Parse(string? stored)
    {
        if (stored is null || JsonSerializer.Deserialize<MailSettings>(stored, Json) is not { } settings)
            return (new MailSettings { LinkJob = new LinkJob() }, false);

        if (settings.LinkJob is not null)
            return (settings, false);

        settings.LinkJob = LinkJobMigration.From(JsonSerializer.Deserialize<PreLinkJobSettings>(stored, Json)!);

        return (settings, true);
    }

    private async Task<bool> TrySaveAsync(string key, string? previous, MailSettings next, CancellationToken cancellation)
    {
        var json = JsonSerializer.Serialize(next, Json);
        var now = DateTime.UtcNow;

        var changed = previous is null
            ? await db.Database.ExecuteSqlAsync($"insert into config (key, value, updated_at) values ({key}, {json}::jsonb, {now}) on conflict (key) do nothing", cancellation)
            : await db.Database.ExecuteSqlAsync($"update config set value = {json}::jsonb, updated_at = {now} where key = {key} and value = {previous}::jsonb", cancellation);

        return changed == 1;
    }
}
