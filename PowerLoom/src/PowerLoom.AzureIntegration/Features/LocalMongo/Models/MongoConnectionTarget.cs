namespace PowerLoom.AzureIntegration.Features.LocalMongo.Models;

// What a Mongo connection string names: the one server's host and `host:port`, and the database path.
public sealed record MongoConnectionTarget(string Host, string Server, string Database);
