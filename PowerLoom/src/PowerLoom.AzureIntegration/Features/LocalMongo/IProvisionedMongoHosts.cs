namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// The host names of the Mongo containers PowerLoom itself started: a Local Mongo connection may point at one of them besides
// the loopback addresses. Answered from the sandbox service's record of what it started, never from a connection row or anything a person typed.
public interface IProvisionedMongoHosts
{
    bool Contains(string host);
}
