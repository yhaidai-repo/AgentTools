using PowerLoom.DevHubIntegration.Features.BrowserArtefacts;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;

namespace PowerLoom.Api.Tests.Probes;

// The browser service's recordings folders as a test sets them; a delete removes the owner from the list unless it is a
// dry run.
public sealed class FakeBrowserArtefacts : IBrowserArtefacts
{
    public List<OwnerArtefacts> Owners { get; } = [];

    public List<(string Owner, bool DryRun)> Deletes { get; } = [];

    public bool IsConfigured => true;

    // Null: the service doesn't answer.
    public bool Reachable { get; set; } = true;

    public Task<IReadOnlyList<OwnerArtefacts>?> ListOwnersAsync(CancellationToken cancellation) =>
        Task.FromResult<IReadOnlyList<OwnerArtefacts>?>(Reachable ? Owners.ToList() : null);

    public Task<DeletedArtefacts?> DeleteOwnerAsync(string owner, bool dryRun, CancellationToken cancellation)
    {
        var found = Owners.SingleOrDefault(entry => entry.Owner == owner);

        Deletes.Add((owner, dryRun));

        if (!dryRun)
            Owners.RemoveAll(entry => entry.Owner == owner);

        return Task.FromResult(found is null ? null : new DeletedArtefacts(owner, 3, found.Bytes, dryRun));
    }
}
