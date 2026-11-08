namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// One row of the sandbox service's GET /sql-local?vault=: the instance's vault and name.
public sealed record SandboxSqlInstance(string? Vault, string? Name);
