using Microsoft.Extensions.Options;
using PowerLoom.SqlIntegration.Features.LocalSql;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// The Mongo containers PowerLoom started, as the sandbox service vouches for them (GET /mongo-local/hosts): see SandboxContainerHosts.
public sealed class SandboxProvisionedMongoHosts(IHttpClientFactory clients, IOptions<SandboxServiceOptions> options, TimeProvider clock, ILogger<SandboxProvisionedMongoHosts> logger) : IProvisionedMongoHosts
{
    private readonly SandboxContainerHosts hosts = new(clients, options, clock, logger, "mongo-local", "Mongo");

    public bool Contains(string host) => hosts.Contains(host);
}
