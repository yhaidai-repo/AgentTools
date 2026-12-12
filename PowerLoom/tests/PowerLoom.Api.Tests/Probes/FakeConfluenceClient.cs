using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Client.Models;

namespace PowerLoom.Api.Tests.Probes;

// Confluence as the tests need it: pages by link, with their files; an unknown link answers 404 like the site.
public sealed class FakeConfluenceClient : IConfluenceClient
{
    public Dictionary<string, ConfluencePage> Pages { get; } = [];

    public Dictionary<string, List<ConfluenceFile>> Files { get; } = [];

    public Dictionary<string, DownloadedFile> Downloads { get; } = [];

    // Set to make the connection test fail the way the site would.
    public ConfluenceRequestException? CheckFailure { get; set; }

    public Task CheckAccessAsync(CancellationToken cancellation) => CheckFailure is null ? Task.CompletedTask : Task.FromException(CheckFailure);

    // Set to make a page read fail the way an unreachable site would.
    public Exception? PageFailure { get; set; }

    public int PageCalls { get; private set; }

    public Task<int> PageVersionAsync(string url, CancellationToken cancellation)
    {
        if (PageFailure is not null)
        {
            return Task.FromException<int>(PageFailure);
        }

        return Pages.TryGetValue(url, out var page) ? Task.FromResult(page.Version) : throw new ConfluenceRequestException(404, "Confluence has no such page (moved, deleted, or not visible to the account)");
    }

    public Task<ConfluencePage> PageAsync(string url, CancellationToken cancellation)
    {
        PageCalls++;

        return Pages.TryGetValue(url, out var page) ? Task.FromResult(page) : throw new ConfluenceRequestException(404, "Confluence has no such page (moved, deleted, or not visible to the account)");
    }

    public Task<IReadOnlyList<ConfluenceFile>> FilesAsync(string url, CancellationToken cancellation) => Task.FromResult<IReadOnlyList<ConfluenceFile>>(Files.GetValueOrDefault(url) ?? []);

    public Task<DownloadedFile> DownloadAsync(ConfluenceFile file, CancellationToken cancellation) => Task.FromResult(Downloads[file.Id]);
}
