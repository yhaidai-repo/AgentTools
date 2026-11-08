namespace PowerLoom.Persistence.Settings;

// The global operational settings (key `operations` in the `config` table), one value for the whole PowerLoom: the
// Configuration app saves them, the services read them when they need a value. The API reads only the Confluence site and
// account; null = never saved, the env default applies.
public sealed record OperationsSettings(string? ConfluenceSite = null, string? ConfluenceEmail = null)
{
    public const string Key = "operations";

    public static async Task<OperationsSettings> ReadAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<OperationsSettings>(db, Key, cancellation) ?? new OperationsSettings();
    }
}
