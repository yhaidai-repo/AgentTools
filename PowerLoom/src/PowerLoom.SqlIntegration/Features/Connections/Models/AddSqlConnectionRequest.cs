namespace PowerLoom.SqlIntegration.Features.Connections.Models;

// HostPort: Local SQL only (ignored by Read SQL).
public sealed record AddSqlConnectionRequest(string Name, string ConnectionString, int? HostPort = null);
