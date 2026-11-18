namespace PowerLoom.AzureIntegration.Features.LocalMongo.Models;

// Without a connection string, PowerLoom starts a Mongo server on this PC and registers it under the name; with one, the string is checked and saved.
// HostPort: the loopback port to publish when a server is started (one of the sandbox service's range when left out), remembered with a typed string too.
public sealed record AddLocalMongoConnectionRequest(string Name, string? ConnectionString = null, int? HostPort = null);
