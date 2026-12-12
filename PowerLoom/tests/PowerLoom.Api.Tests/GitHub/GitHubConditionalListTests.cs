using System.Net;
using System.Text.Json;
using PowerLoom.GitHubIntegration.Client;
using PowerLoom.GitHubIntegration.Client.Models;

namespace PowerLoom.Api.Tests.GitHub;

public sealed class GitHubConditionalListTests
{
    [Fact]
    public async Task Single_page_answer_returns_its_etag()
    {
        using var handler = new EtagHandler(request => Answer(Body(3), "\"v1\""));
        using var http = new HttpClient(handler);

        var page = await new GitHubClient(http, "synthetic").ListOpenPullRequestsAsync("synthetic", "demo", null, CancellationToken.None);

        Assert.Equal(3, page.Pulls!.Count);
        Assert.Equal("\"v1\"", page.ETag);
        Assert.Null(handler.IfNoneMatch);
    }

    [Fact]
    public async Task Not_modified_answer_is_an_unchanged_page_and_sends_the_etag()
    {
        using var handler = new EtagHandler(request => new HttpResponseMessage(HttpStatusCode.NotModified));
        using var http = new HttpClient(handler);

        var page = await new GitHubClient(http, "synthetic").ListOpenPullRequestsAsync("synthetic", "demo", "\"v1\"", CancellationToken.None);

        Assert.Null(page.Pulls);
        Assert.Equal("\"v1\"", page.ETag);
        Assert.Equal("\"v1\"", handler.IfNoneMatch);
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task Full_first_page_is_listed_completely_and_not_cached()
    {
        using var handler = new EtagHandler(request => Answer(Body(request.RequestUri!.Query.EndsWith("&page=1") ? 100 : 0), "\"v1\""));
        using var http = new HttpClient(handler);

        var page = await new GitHubClient(http, "synthetic").ListOpenPullRequestsAsync("synthetic", "demo", null, CancellationToken.None);

        Assert.Equal(100, page.Pulls!.Count);
        Assert.Null(page.ETag);
    }

    [Fact]
    public async Task Failure_while_checking_is_an_error_not_an_empty_list()
    {
        using var handler = new EtagHandler(request => Answer("unavailable", null, HttpStatusCode.ServiceUnavailable));
        using var http = new HttpClient(handler);

        await Assert.ThrowsAsync<GitHubRequestException>(() => new GitHubClient(http, "synthetic").ListOpenPullRequestsAsync("synthetic", "demo", "\"v1\"", CancellationToken.None));
    }

    [Fact]
    public void Etag_cache_is_bounded()
    {
        var etags = new GitHubEtags();
        var cached = new GitHubCachedPullRequests("\"v1\"", []);

        foreach (var number in Enumerable.Range(0, GitHubEtags.MaxEntries + 1))
            etags.Store($"owner/repo-{number}", cached);

        Assert.Null(etags.Find("owner/repo-0"));
        Assert.NotNull(etags.Find($"owner/repo-{GitHubEtags.MaxEntries}"));
    }

    private static string Body(int count) => JsonSerializer.Serialize(Enumerable.Range(1, count).Select(number => new
    {
        number, title = $"PR {number}", user = new { login = "sam" }, head = new { @ref = "feature", sha = "head" },
        @base = new { @ref = "main", sha = "base" }, draft = false, created_at = "2026-10-26T00:00:00Z", html_url = $"https://github.com/synthetic/demo/pull/{number}"
    }));

    private static HttpResponseMessage Answer(string body, string? etag, HttpStatusCode status = HttpStatusCode.OK)
    {
        var response = new HttpResponseMessage(status) { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };

        if (etag is not null)
            response.Headers.TryAddWithoutValidation("ETag", etag);

        return response;
    }

    private sealed class EtagHandler(Func<HttpRequestMessage, HttpResponseMessage> response) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        public string? IfNoneMatch { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            IfNoneMatch = request.Headers.TryGetValues("If-None-Match", out var values) ? values.Single() : null;

            return Task.FromResult(response(request));
        }
    }
}
