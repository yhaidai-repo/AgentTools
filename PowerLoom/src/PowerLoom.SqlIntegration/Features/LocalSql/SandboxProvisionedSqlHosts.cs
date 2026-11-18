using Microsoft.Extensions.Options;

namespace PowerLoom.SqlIntegration.Features.LocalSql;

// The SQL Server containers PowerLoom started, as the sandbox service vouches for them (GET /sql-local/hosts): see SandboxContainerHosts.
public sealed class SandboxProvisionedSqlHosts(IHttpClientFactory clients, IOptions<SandboxServiceOptions> options, TimeProvider clock, ILogger<SandboxProvisionedSqlHosts> logger) : IProvisionedSqlHosts
{
    public const string HttpClientName = "sandbox";

    private readonly SandboxContainerHosts hosts = new(clients, options, clock, logger, "sql-local", "SQL");

    public bool Contains(string host) => hosts.Contains(host);
}
