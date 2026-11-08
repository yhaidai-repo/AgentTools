namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// One row of the sandbox service's GET /sql-local: only the container name is read.
public sealed record ProvisionedSqlInstance(string? Host);
