namespace PowerLoom.Persistence.Settings;

// The vault's Confluence settings in PowerLoom's `config` table (key `vault:<name>:confluence`), under the key the
// TypeScript side uses. Null until the vault's integration was saved once.
public static class VaultConfluence
{
    private const string Key = "confluence";

    public static Task<ConfluenceSettings?> ReadAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        return VaultSettings.ReadAsync<ConfluenceSettings>(db, vault, Key, cancellation);
    }

    public static Task SaveAsync(PowerLoomDbContext db, string vault, ConfluenceSettings settings, CancellationToken cancellation)
    {
        return VaultSettings.SaveAsync(db, vault, Key, settings, cancellation);
    }
}
