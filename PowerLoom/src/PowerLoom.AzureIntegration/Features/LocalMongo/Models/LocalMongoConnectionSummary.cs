namespace PowerLoom.AzureIntegration.Features.LocalMongo.Models;

// A connection without its string: the browser never gets it back.
public sealed record LocalMongoConnectionSummary(string Name, string Server, string Database, bool Enabled, int? HostPort = null);
