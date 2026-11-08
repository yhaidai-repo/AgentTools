using PowerLoom.ConfluenceIntegration.Client.Models;
using PowerLoom.ConfluenceIntegration.Settings;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration.Client;

// The vault's settings are read from the database each time a client is made, so a change counts without a restart.
public sealed class ConfluenceClientFactory(IHttpClientFactory httpClients, IServiceScopeFactory scopes) : IConfluenceClientFactory
{
    public async Task<ConfluenceClientResult> CreateAsync(string vault, CancellationToken cancellation)
    {
        var settings = await SettingsOfAsync(vault, cancellation);
        var problem = settings.ProblemOf(vault);

        return problem is null ? ConfluenceClientResult.Ready(For(settings)) : ConfluenceClientResult.Unavailable(problem);
    }

    public IConfluenceClient For(ConfluenceSettings settings)
    {
        return new ConfluenceClient(httpClients.CreateClient(ConfluenceIntegrationSetup.HttpClientName), settings.Email.Trim(), settings.ApiToken.Trim(), settings.Site.Trim());
    }

    private async Task<ConfluenceSettings> SettingsOfAsync(string vault, CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ConfluenceSettingsStore>().ReadEffectiveAsync(vault, cancellation);
    }
}
