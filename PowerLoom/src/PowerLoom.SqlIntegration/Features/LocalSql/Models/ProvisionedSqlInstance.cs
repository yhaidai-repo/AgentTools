namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// One row of the sandbox service's GET /sql-local/hosts: only the container name is read (its address is for the agent-runner's lookup check).
public sealed record ProvisionedSqlInstance(string? Host);
