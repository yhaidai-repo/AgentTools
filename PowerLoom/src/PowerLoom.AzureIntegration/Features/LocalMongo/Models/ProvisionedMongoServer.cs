namespace PowerLoom.AzureIntegration.Features.LocalMongo.Models;

// The sandbox service's answer to a provision: how to sign in to the new server. The password is never logged or shown.
public sealed record ProvisionedMongoServer(string Host, int Port, string User, string Password, int? HostPort);
