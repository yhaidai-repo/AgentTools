using System.Net;
using System.Text;

namespace PowerLoom.Api.Tests.Mail;

// A scripted HTTP server for the OAuth token endpoints and the Gmail and Graph APIs: no network. A route is a function of the request;
// every request is recorded with its body, so a test can check what was sent.
public sealed class FakeMailHttp : HttpMessageHandler, IHttpClientFactory
{
    private readonly List<(string Prefix, Func<HttpRequestMessage, string, (HttpStatusCode Status, string Body)> Answer)> _routes = [];

    public List<(HttpMethod Method, string Url, string Body, string? Authorization)> Requests { get; } = [];

    public FakeMailHttp Route(string urlPrefix, Func<HttpRequestMessage, string, (HttpStatusCode Status, string Body)> answer)
    {
        _routes.Add((urlPrefix, answer));

        return this;
    }

    public FakeMailHttp Json(string urlPrefix, string json) => Route(urlPrefix, (_, _) => (HttpStatusCode.OK, json));

    public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
        var url = request.RequestUri!.AbsoluteUri;

        Requests.Add((request.Method, url, body, request.Headers.Authorization?.ToString()));

        var route = _routes.LastOrDefault(entry => url.StartsWith(entry.Prefix, StringComparison.Ordinal));

        if (route.Answer is null)
            return new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent($"no fake route for {url}") };

        var (status, content) = route.Answer(request, body);

        return new HttpResponseMessage(status) { Content = new StringContent(content, Encoding.UTF8, "application/json") };
    }
}
