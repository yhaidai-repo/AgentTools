using System.Net.Http.Headers;
using System.Text;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using PowerLoom.ConfluenceIntegration.Client.Models;
using PowerLoom.Domain.Pbis;

namespace PowerLoom.ConfluenceIntegration.Client;

// Read-only Confluence Cloud REST client (API v2) for the pages a link points to.
public sealed class ConfluenceClient(HttpClient http, string email, string apiToken, string site) : IConfluenceClient
{
    private const int FilesPageSize = 100;
    private const string MediaHostSuffix = ".media.atlassian.com";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // The answers Confluence gives for the usual problems, in words the user can act on.
    private static readonly Dictionary<int, string> StatusReasons = new()
    {
        [401] = "Confluence rejected the credentials (the account email and API token in Configuration → Integrations; an API token can expire)",
        [403] = "the Confluence account has no access to this page",
        [404] = "Confluence has no such page (moved, deleted, or not visible to the account)",
    };

    private readonly AuthenticationHeaderValue _authorization = new("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{email}:{apiToken}")));
    private readonly Uri _trustedSite = TrustedSite(site);

    public async Task<int> PageVersionAsync(string url, CancellationToken cancellation)
    {
        var page = await GetJsonAsync<PageDto>(PageApiUrl(url), cancellation);

        return page.Version.Number;
    }

    public async Task<ConfluencePage> PageAsync(string url, CancellationToken cancellation)
    {
        var page = await GetJsonAsync<PageDto>($"{PageApiUrl(url)}?body-format=view", cancellation);

        return new ConfluencePage(page.Id, page.Title, page.Version.Number, page.Body?.View?.Value ?? "");
    }

    public async Task CheckAccessAsync(CancellationToken cancellation)
    {
        await GetJsonAsync<SpacesDto>($"{_trustedSite.GetLeftPart(UriPartial.Authority)}/wiki/api/v2/spaces?limit=1", cancellation);
    }

    public async Task<IReadOnlyList<ConfluenceFile>> FilesAsync(string url, CancellationToken cancellation)
    {
        RequireTrusted(url);
        var site = ConfluencePageLinks.Site(url);
        var files = new List<ConfluenceFile>();
        var next = $"/wiki/api/v2/pages/{RequirePageId(url)}/attachments?limit={FilesPageSize}";

        var visited = new HashSet<string>(StringComparer.Ordinal);
        while (next is not null)
        {
            var target = new Uri(new Uri(site), next).AbsoluteUri;
            if (!visited.Add(target)) throw new ConfluenceRequestException(502, "Confluence attachment pagination repeated a page");
            var batch = await GetJsonAsync<FilesDto>(target, cancellation);

            files.AddRange(batch.Results.Select(file => new ConfluenceFile(file.Id, file.Title, file.MediaType, file.FileSize, DownloadUrl(site, file.DownloadLink))));
            next = batch.Links?.Next;
        }

        return files;
    }

    public async Task<DownloadedFile> DownloadAsync(ConfluenceFile file, CancellationToken cancellation)
    {
        using var response = await RequestAsync(file.DownloadUrl, "*/*", followsMediaRedirect: true, cancellation);

        if (!response.IsSuccessStatusCode)
            throw Failure((int)response.StatusCode, $"download of {file.FileName}");

        return new DownloadedFile(file.FileName, response.Content.Headers.ContentType?.ToString() ?? file.MediaType, await response.Content.ReadAsByteArrayAsync(cancellation));
    }

    private string PageApiUrl(string url)
    {
        RequireTrusted(url);

        return $"{ConfluencePageLinks.Site(url)}/wiki/api/v2/pages/{RequirePageId(url)}";
    }

    private async Task<T> GetJsonAsync<T>(string url, CancellationToken cancellation)
    {
        using var response = await RequestAsync(url, "application/json", followsMediaRedirect: false, cancellation);

        if (!response.IsSuccessStatusCode)
            throw Failure((int)response.StatusCode, url);

        return await response.Content.ReadFromJsonAsync<T>(Json, cancellation) ?? throw new ConfluenceRequestException(502, $"Confluence answered nothing for {url}");
    }

    private static Uri TrustedSite(string site)
    {
        if (!Uri.TryCreate(site, UriKind.Absolute, out var target) || target.Scheme != "https" || target.UserInfo.Length != 0)
            throw new ConfluenceRequestException(400, "the Confluence site must be a trusted HTTPS site");
        return target;
    }

    private Uri RequireTrusted(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var target) || target.Scheme != "https" || target.UserInfo.Length != 0 || !string.Equals(target.Authority, _trustedSite.Authority, StringComparison.OrdinalIgnoreCase))
            throw new ConfluenceRequestException(400, "Confluence target must belong to the vault's trusted HTTPS Confluence site");
        return target;
    }

    private async Task<HttpResponseMessage> RequestAsync(string url, string accept, bool followsMediaRedirect, CancellationToken cancellation)
    {
        var target = RequireTrusted(url);
        for (var hop = 0; hop <= 5; hop++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, target) { Headers = { Authorization = _authorization, Accept = { new MediaTypeWithQualityHeaderValue(accept) } } };
            var response = await http.SendAsync(request, cancellation);
            if (!IsRedirect(response)) return response;
            var location = response.Headers.Location;
            response.Dispose();
            if (location is null) throw new ConfluenceRequestException(502, "Confluence redirect has no location");
            var next = new Uri(target, location);

            if (followsMediaRedirect && IsAtlassianMedia(next))
            {
                return await RequestMediaAsync(next, accept, cancellation);
            }

            target = RequireTrusted(next.AbsoluteUri);
        }
        throw new ConfluenceRequestException(502, "Confluence redirected too many times");
    }

    // The media link carries its own access token: the Confluence credentials never leave the site, and it gets one hop only.
    private async Task<HttpResponseMessage> RequestMediaAsync(Uri target, string accept, CancellationToken cancellation)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, target) { Headers = { Accept = { new MediaTypeWithQualityHeaderValue(accept) } } };
        var response = await http.SendAsync(request, cancellation);

        if (!IsRedirect(response))
        {
            return response;
        }

        response.Dispose();

        throw new ConfluenceRequestException(502, "Atlassian's media host redirected the download again");
    }

    private static bool IsRedirect(HttpResponseMessage response) => (int)response.StatusCode is 301 or 302 or 303 or 307 or 308;

    private static bool IsAtlassianMedia(Uri target)
    {
        var isPlainHttps = target.Scheme == "https" && target.IsDefaultPort && target.UserInfo.Length == 0;

        return isPlainHttps && target.IdnHost.EndsWith(MediaHostSuffix, StringComparison.OrdinalIgnoreCase);
    }

    private static string DownloadUrl(string site, string link)
    {
        var path = link.StartsWith('/') && !link.StartsWith("//", StringComparison.Ordinal) && !link.StartsWith("/wiki/", StringComparison.Ordinal) ? $"/wiki{link}" : link;
        return new Uri(new Uri($"{site}/wiki/"), path).AbsoluteUri;
    }

    private static string RequirePageId(string url)
    {
        return ConfluencePageLinks.PageId(url) ?? throw new ConfluenceRequestException(400, "the link isn't a /pages/<id> link (short /wiki/x/ links can't be read; use the page's full link)");
    }

    private static ConfluenceRequestException Failure(int status, string what) => new(status, StatusReasons.GetValueOrDefault(status) ?? $"Confluence answered {status} for {what}");

    private sealed record PageDto(string Id, string Title, VersionDto Version, BodyDto? Body);

    private sealed record VersionDto(int Number);

    private sealed record BodyDto(ViewDto? View);

    private sealed record ViewDto(string? Value);

    private sealed record FileDto(string Id, string Title, string MediaType, long FileSize, string DownloadLink);

    private sealed record FilesDto(List<FileDto> Results, [property: JsonPropertyName("_links")] LinksDto? Links);

    private sealed record LinksDto(string? Next);

    private sealed record SpacesDto(List<JsonElement>? Results);
}
