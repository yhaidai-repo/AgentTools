using Microsoft.Extensions.Options;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration.Settings;

// The Confluence settings that apply to a vault: its own once saved, else the old PowerLoom-wide account (the env token
// and the site and email Settings once saved), so a vault that never saved its own keeps working as before.
public sealed class ConfluenceSettingsStore(PowerLoomDbContext db, IOptions<ConfluenceOptions> env)
{
    public async Task<ConfluenceSettings> ReadEffectiveAsync(string vault, CancellationToken cancellation)
    {
        return await VaultConfluence.ReadAsync(db, vault, cancellation) ?? await ReadFallbackAsync(cancellation);
    }

    public Task SaveAsync(string vault, ConfluenceSettings settings, CancellationToken cancellation) => VaultConfluence.SaveAsync(db, vault, settings, cancellation);

    private async Task<ConfluenceSettings> ReadFallbackAsync(CancellationToken cancellation)
    {
        return env.Value.AsFallback(await LegacyConfluenceDefaults.ReadAsync(db, cancellation));
    }
}
