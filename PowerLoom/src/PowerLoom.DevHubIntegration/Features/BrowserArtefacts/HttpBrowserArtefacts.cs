using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.Options;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;

namespace PowerLoom.DevHubIntegration.Features.BrowserArtefacts;

// Calls the browser service (compose service `browser`, docs/browser-service.md) with its token.
public sealed class HttpBrowserArtefacts(IHttpClientFactory clients, IOptions<BrowserServiceOptions> options, ILogger<HttpBrowserArtefacts> logger) : IBrowserArtefacts
{
    public const string HttpClientName = "browser";
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(30);

    public bool IsConfigured => options.Value.IsConfigured;

    public Task<IReadOnlyList<OwnerArtefacts>?> ListOwnersAsync(CancellationToken cancellation) =>
        SendAsync<IReadOnlyList<OwnerArtefacts>>(HttpMethod.Get, "/artifacts/owners", cancellation);

    public Task<DeletedArtefacts?> DeleteOwnerAsync(string owner, bool dryRun, CancellationToken cancellation) =>
        SendAsync<DeletedArtefacts>(HttpMethod.Delete, $"/artifacts/{Uri.EscapeDataString(owner)}?dryRun={(dryRun ? "true" : "false")}", cancellation);

    private async Task<T?> SendAsync<T>(HttpMethod method, string path, CancellationToken cancellation)
        where T : class
    {
        try
        {
            return await SendOrThrowAsync<T>(method, path, cancellation);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            logger.LogWarning("The browser service's {Method} {Path} didn't answer: {Error}", method, path, error.Message);

            return null;
        }
    }

    private async Task<T?> SendOrThrowAsync<T>(HttpMethod method, string path, CancellationToken cancellation)
        where T : class
    {
        using var http = clients.CreateClient(HttpClientName);
        http.Timeout = CallTimeout;

        using var request = new HttpRequestMessage(method, $"{options.Value.Url.TrimEnd('/')}{path}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.Value.Token);

        using var response = await http.SendAsync(request, cancellation);

        response.EnsureSuccessStatusCode();

        return await response.Content.ReadFromJsonAsync<T>(cancellation);
    }
}
