using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.Contracts;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Starts and removes the Mongo containers of Local Mongo: the sandbox service is the one PowerLoom service with Docker access.
public interface ILocalMongoProvisioner
{
    // Starts a one-node replica-set Mongo for the vault under the name, or says why it could not.
    Task<Outcome<ProvisionedMongoServer>> ProvisionAsync(string vault, string name, int? hostPort, CancellationToken cancellation);

    // Removes the container; its data stays on its volume, so provisioning the name again picks it up.
    Task<Outcome<bool>> RemoveAsync(string vault, string name, CancellationToken cancellation);
}
