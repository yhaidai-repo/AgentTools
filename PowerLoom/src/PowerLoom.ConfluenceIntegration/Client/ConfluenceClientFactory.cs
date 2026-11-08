using Microsoft.Extensions.Options;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration.Client;

// The site and the account are read from Settings each time a client is made, so a change counts without a restart.
public sealed class ConfluenceClientFactory(IHttpClientFactory httpClients, IOptions<ConfluenceOptions> options, IServiceScopeFactory scopes) : IConfluenceClientFactory
{
    public async Task<IConfluenceClient?> CreateAsync(CancellationToken cancellation)
    {
        var credentials = options.Value.With(await SavedAsync(cancellation));

        return credentials.IsConfigured ? new ConfluenceClient(httpClients.CreateClient(ConfluenceIntegrationSetup.HttpClientName), credentials.Email.Trim(), credentials.ApiToken.Trim(), credentials.Site.Trim()) : null;
    }

    private async Task<OperationsSettings> SavedAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();

        return await OperationsSettings.ReadAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), cancellation);
    }
}
