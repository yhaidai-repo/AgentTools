using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Docs.Facts;

public sealed class FactSettingsStore(PowerLoomDbContext db)
{
    public const string SettingsKey = "facts";

    public async Task<FactSettings> ReadAsync(string vault, CancellationToken cancellation) => await VaultSettings.ReadAsync<FactSettings>(db, vault, SettingsKey, cancellation) ?? new FactSettings();

    public Task SaveAsync(string vault, FactSettings settings, CancellationToken cancellation) => VaultSettings.SaveAsync(db, vault, SettingsKey, settings, cancellation);
}
