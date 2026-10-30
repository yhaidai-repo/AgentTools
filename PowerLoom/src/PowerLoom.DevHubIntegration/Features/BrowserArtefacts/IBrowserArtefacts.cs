using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;

namespace PowerLoom.DevHubIntegration.Features.BrowserArtefacts;

// The browser service's recordings (its browser-recordings volume, `<owner>/<case>/`), which this container can't reach
// itself. Null answers mean the service didn't answer: the cleanup tries again the next day.
public interface IBrowserArtefacts
{
    // False while Browser__Url / Browser__Token aren't set: there is no browser service to clean.
    bool IsConfigured { get; }

    Task<IReadOnlyList<OwnerArtefacts>?> ListOwnersAsync(CancellationToken cancellation);

    Task<DeletedArtefacts?> DeleteOwnerAsync(string owner, bool dryRun, CancellationToken cancellation);
}
