using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.SqlIntegration.Settings;

// The vault's Local SQL settings in PowerLoom's `config` table, under the key the TypeScript side (the agent-runner) reads.
// A key of its own: Read SQL's rows are never read or written here.
public sealed class LocalSqlSettingsStore(PowerLoomDbContext db)
{
    private const string LocalSqlKey = "localSql";

    public async Task<LocalSqlSettings> ReadAsync(string vault, CancellationToken cancellation) => await VaultSettings.ReadAsync<LocalSqlSettings>(db, vault, LocalSqlKey, cancellation) ?? new LocalSqlSettings();

    public Task SaveAsync(string vault, LocalSqlSettings settings, CancellationToken cancellation) => VaultSettings.SaveAsync(db, vault, LocalSqlKey, settings, cancellation);
}
