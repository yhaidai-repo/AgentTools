using PowerLoom.AdoIntegration.Client.Models;

namespace PowerLoom.AdoIntegration.Client;

public sealed class AdoClientFactory(IHttpClientFactory httpClients) : IAdoClientFactory
{
    public IAdoClient For(AdoConnection connection) => new AdoClient(httpClients.CreateClient(AdoIntegrationSetup.HttpClientName), connection);

    public IAdoClient For(AdoConnection connection, AdoRetryPolicy retry) => new AdoClient(httpClients.CreateClient(AdoIntegrationSetup.HttpClientName), connection, retry);
}
