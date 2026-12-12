using System.Net;
using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Client.Models;

namespace PowerLoom.Api.Tests.Confluence;

public sealed class ConfluenceClientBoundaryTests
{
    private const string Site = "https://trusted.example.invalid";
    private const string Page = Site + "/wiki/spaces/D/pages/123/demo";
    private static ConfluenceFile FileOf(string url) => new("1", "demo.txt", "text/plain", 4, url);

    [Theory]
    [InlineData("https://foreign.example.invalid/wiki/pages/123")]
    [InlineData("http://trusted.example.invalid/wiki/pages/123")]
    public async Task All_entry_paths_reject_untrusted_targets_before_requests(string target)
    {
        using var handler = new FakeHandler(_ => Json("{}"));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.PageAsync(target, CancellationToken.None));
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.FilesAsync(target, CancellationToken.None));
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.DownloadAsync(FileOf(target), CancellationToken.None));
        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task The_page_version_is_read_without_the_body()
    {
        using var handler = new FakeHandler(_ => Json("""{"id":"123","title":"Demo","version":{"number":7}}"""));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        var version = await client.PageVersionAsync(Page, CancellationToken.None);

        Assert.Equal(7, version);
        Assert.Equal(Site + "/wiki/api/v2/pages/123", handler.LastUri!.AbsoluteUri);
    }

    [Fact]
    public async Task The_page_version_of_an_untrusted_target_is_refused_before_a_request()
    {
        using var handler = new FakeHandler(_ => Json("{}"));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.PageVersionAsync("https://foreign.example.invalid/wiki/pages/123", CancellationToken.None));

        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task Attachment_links_are_deserialized_and_all_pages_are_read()
    {
        using var handler = new FakeHandler(call => Json(call == 1
            ? """{"results":[{"id":"1","title":"one","mediaType":"text/plain","fileSize":4,"downloadLink":"/download/attachments/123/one"}],"_links":{"next":"/wiki/next"}}"""
            : """{"results":[{"id":"2","title":"two","mediaType":"text/plain","fileSize":4,"downloadLink":"/download/attachments/123/two"}]}"""));
        using var http = new HttpClient(handler);
        var files = await new ConfluenceClient(http, "synthetic", "synthetic", Site).FilesAsync(Page, CancellationToken.None);
        Assert.Equal(2, files.Count);
        Assert.Equal(Site + "/wiki/download/attachments/123/one", files[0].DownloadUrl);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task Redirects_and_continuation_targets_are_validated_before_forwarding_credentials()
    {
        using var handler = new FakeHandler(_ => Redirect("https://foreign.example.invalid/capture"));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.PageAsync(Page, CancellationToken.None));
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.DownloadAsync(FileOf(Site + "/wiki/file"), CancellationToken.None));
        Assert.Equal(2, handler.Calls);
        handler.Answer = _ => Json("""{"results":[],"_links":{"next":"https://foreign.example.invalid/capture"}}""");
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.FilesAsync(Page, CancellationToken.None));
        Assert.Equal(3, handler.Calls);
    }

    [Fact]
    public async Task Trusted_redirects_work_and_later_page_failures_do_not_return_partial_results()
    {
        using var handler = new FakeHandler(call => call == 1 ? Redirect("/wiki/final") : Json("""{"id":"123","title":"Demo","version":{"number":1}}"""));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);
        Assert.Equal("Demo", (await client.PageAsync(Page, CancellationToken.None)).Title);
        handler.Answer = call => call == 3 ? Json("""{"results":[],"_links":{"next":"/wiki/next"}}""") : new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.FilesAsync(Page, CancellationToken.None));
        Assert.Equal(4, handler.Calls);
    }

    [Theory]
    [InlineData("https://api.media.atlassian.com/file/1/binary?token=synthetic")]
    [InlineData("https://files.media.atlassian.com/file/1/binary")]
    public async Task Downloads_follow_a_media_host_redirect_without_credentials(string media)
    {
        using var handler = new FakeHandler(call => call switch
        {
            1 => Redirect("/wiki/moved"),
            2 => Redirect(media),
            _ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("demo") }
        });
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        var downloaded = await client.DownloadAsync(FileOf(Site + "/wiki/file"), CancellationToken.None);

        Assert.Equal("demo", System.Text.Encoding.UTF8.GetString(downloaded.Bytes));
        Assert.Equal(3, handler.Calls);
    }

    [Theory]
    [InlineData("http://api.media.atlassian.com/file")]
    [InlineData("https://api.media.atlassian.com:8443/file")]
    [InlineData("https://user@api.media.atlassian.com/file")]
    [InlineData("https://media.atlassian.com/file")]
    [InlineData("https://evilmedia.atlassian.com/file")]
    [InlineData("https://api.media.atlassian.com.example.invalid/file")]
    [InlineData("https://foreign.example.invalid/file")]
    public async Task Downloads_refuse_redirects_to_any_other_target(string target)
    {
        using var handler = new FakeHandler(_ => Redirect(target));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.DownloadAsync(FileOf(Site + "/wiki/file"), CancellationToken.None));

        Assert.Equal(1, handler.Calls);
    }

    [Theory]
    [InlineData("https://api.media.atlassian.com/again")]
    [InlineData("/again")]
    [InlineData(Site + "/wiki/file")]
    public async Task Downloads_refuse_a_second_redirect_from_the_media_host(string second)
    {
        using var handler = new FakeHandler(call => Redirect(call == 1 ? "https://api.media.atlassian.com/file" : second));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.DownloadAsync(FileOf(Site + "/wiki/file"), CancellationToken.None));

        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task Requests_other_than_downloads_refuse_a_media_host_redirect()
    {
        using var handler = new FakeHandler(_ => Redirect("https://api.media.atlassian.com/file"));
        using var http = new HttpClient(handler);
        var client = new ConfluenceClient(http, "synthetic", "synthetic", Site);

        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.PageAsync(Page, CancellationToken.None));
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.FilesAsync(Page, CancellationToken.None));
        await Assert.ThrowsAsync<ConfluenceRequestException>(() => client.CheckAccessAsync(CancellationToken.None));

        Assert.Equal(3, handler.Calls);
    }

    private static HttpResponseMessage Json(string value) => new(HttpStatusCode.OK) { Content = new StringContent(value, System.Text.Encoding.UTF8, "application/json") };
    private static HttpResponseMessage Redirect(string location) => new(HttpStatusCode.Found) { Headers = { Location = new Uri(location, UriKind.RelativeOrAbsolute) } };
    private sealed class FakeHandler(Func<int, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public Func<int, HttpResponseMessage> Answer { get; set; } = answer;
        public int Calls { get; private set; }
        public Uri? LastUri { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            AssertCredentialsStayOnSite(request);
            LastUri = request.RequestUri;
            return Task.FromResult(Answer(++Calls));
        }

        private static void AssertCredentialsStayOnSite(HttpRequestMessage request)
        {
            if (request.RequestUri!.GetLeftPart(UriPartial.Authority) == Site)
            {
                Assert.Equal("Basic", request.Headers.Authorization?.Scheme);
                return;
            }

            Assert.EndsWith(".media.atlassian.com", request.RequestUri.Authority);
            Assert.Null(request.Headers.Authorization);
            Assert.False(request.Headers.Contains("Cookie"));
        }
    }
}
