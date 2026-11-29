using PowerLoom.Features.GoogleAccount;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.GoogleDriveIntegration.Settings;

namespace PowerLoom.GoogleDriveIntegration.Features.Connection;

public sealed class GoogleOAuthClients(GoogleDriveSettingsStore store) : IGoogleOAuthClients
{
    public async Task<GoogleClient?> FindAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        return settings.HasClient ? new GoogleClient(settings.ClientId, settings.ClientSecret) : null;
    }
}
