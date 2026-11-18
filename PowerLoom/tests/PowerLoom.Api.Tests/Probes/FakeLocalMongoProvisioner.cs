using PowerLoom.AzureIntegration.Features.LocalMongo;
using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.Contracts;

namespace PowerLoom.Api.Tests.Probes;

// Stands in for the sandbox service's /mongo-local routes: remembers what it was asked to start and remove.
public sealed class FakeLocalMongoProvisioner : ILocalMongoProvisioner
{
    public const string Password = "p@ss/w0rd+1";

    public List<string> Provisioned { get; } = [];

    public List<string> Removed { get; } = [];

    public Problem? Failure { get; set; }

    // Runs while a server is being started, as a change made by someone else would.
    public Func<Task>? WhileProvisioning { get; set; }

    public async Task<Outcome<ProvisionedMongoServer>> ProvisionAsync(string vault, string name, int? hostPort, CancellationToken cancellation)
    {
        if (Failure is not null)
            return Outcome<ProvisionedMongoServer>.Failure(Failure);

        Provisioned.Add($"{vault}/{name}");

        if (WhileProvisioning is not null)
            await WhileProvisioning();

        return Outcome<ProvisionedMongoServer>.Success(new ProvisionedMongoServer($"powerloom-mongo-{vault}-{name}", 27017, "powerloom", Password, hostPort ?? 27100));
    }

    public Task<Outcome<bool>> RemoveAsync(string vault, string name, CancellationToken cancellation)
    {
        if (Failure is not null)
            return Task.FromResult(Outcome<bool>.Failure(Failure));

        Removed.Add($"{vault}/{name}");

        return Task.FromResult(Outcome<bool>.Success(true));
    }
}
