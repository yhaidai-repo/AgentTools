using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.AzureIntegration.Settings;

// The vault's Local Mongo settings in PowerLoom's `config` table, under the key the TypeScript side (the agent-runner) reads.
// A key of its own: Read Azure's rows are never read or written here.
public class LocalMongoSettingsStore(PowerLoomDbContext db)
{
    private const string LocalMongoKey = "localMongo";

    public virtual async Task<LocalMongoSettings> ReadAsync(string vault, CancellationToken cancellation) => await VaultSettings.ReadAsync<LocalMongoSettings>(db, vault, LocalMongoKey, cancellation) ?? new LocalMongoSettings();

    public virtual Task SaveAsync(string vault, LocalMongoSettings settings, CancellationToken cancellation) => VaultSettings.SaveAsync(db, vault, LocalMongoKey, settings, cancellation);
}
