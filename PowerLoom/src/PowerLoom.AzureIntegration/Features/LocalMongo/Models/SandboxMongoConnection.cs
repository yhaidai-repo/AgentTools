namespace PowerLoom.AzureIntegration.Features.LocalMongo.Models;

// The sandbox service's JSON for a Mongo instance with its sign-in (POST /mongo-local): only what is read.
public sealed record SandboxMongoConnection(string? Host, int Port, string? User, string? Password, int? HostPort);
