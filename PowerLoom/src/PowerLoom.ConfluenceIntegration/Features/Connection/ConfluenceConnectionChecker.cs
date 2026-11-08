using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Features.Connection.Models;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration.Features.Connection;

// Checks the site, the account and the token in one go, as the Integrations page needs.
public sealed class ConfluenceConnectionChecker(IConfluenceClientFactory clients)
{
    public async Task<ConfluenceCheck> CheckAsync(ConfluenceSettings settings, CancellationToken cancellation)
    {
        if (!settings.IsConfigured)
            return new ConfluenceCheck(false, "Enter the site (an https address), the account email and the API token first.");

        try
        {
            await clients.For(settings).CheckAccessAsync(cancellation);

            return new ConfluenceCheck(true, $"Connected to {new Uri(settings.Site.Trim()).Host} as {settings.Email.Trim()}.");
        }
        catch (Exception error) when (error is ConfluenceRequestException or HttpRequestException or TaskCanceledException)
        {
            return new ConfluenceCheck(false, error.Message);
        }
    }
}
