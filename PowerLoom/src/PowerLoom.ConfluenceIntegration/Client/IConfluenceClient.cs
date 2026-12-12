using PowerLoom.ConfluenceIntegration.Client.Models;

namespace PowerLoom.ConfluenceIntegration.Client;

// Read-only Confluence Cloud access for the pages a link points to. Never add write calls.
public interface IConfluenceClient
{
    // Throws ConfluenceRequestException when the site, account or token isn't accepted; the connection test uses it.
    Task CheckAccessAsync(CancellationToken cancellation);

    // The page's current version number only: no body is fetched.
    Task<int> PageVersionAsync(string url, CancellationToken cancellation);

    Task<ConfluencePage> PageAsync(string url, CancellationToken cancellation);

    // Every file attached to the page.
    Task<IReadOnlyList<ConfluenceFile>> FilesAsync(string url, CancellationToken cancellation);

    Task<DownloadedFile> DownloadAsync(ConfluenceFile file, CancellationToken cancellation);
}
