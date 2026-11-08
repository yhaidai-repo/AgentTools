namespace PowerLoom.Persistence.Settings;

// The Confluence site and account that were once global settings (key `operations` in the `config` table, saved by the
// Configuration app before Confluence became a per-vault integration). Only the fallback of a vault with no Confluence
// settings of its own reads them; nothing writes them any more. Null = never saved, the env default applies.
public sealed record LegacyConfluenceDefaults(string? ConfluenceSite = null, string? ConfluenceEmail = null)
{
    public const string Key = "operations";

    public static async Task<LegacyConfluenceDefaults> ReadAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<LegacyConfluenceDefaults>(db, Key, cancellation) ?? new LegacyConfluenceDefaults();
    }
}
