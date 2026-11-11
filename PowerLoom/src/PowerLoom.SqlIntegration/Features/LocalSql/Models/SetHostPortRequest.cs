namespace PowerLoom.SqlIntegration.Features.LocalSql.Models;

// The port on the PC's loopback the connection's server is published on; null = none.
public sealed record SetHostPortRequest(int? HostPort);
