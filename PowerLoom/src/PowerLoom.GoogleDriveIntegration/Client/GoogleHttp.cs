using System.Net.Http.Json;
using System.Text.Json;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.GoogleDriveIntegration.Client;

// How every Google call goes out and comes back: a refusal, an unreachable Google and a timeout are all GoogleRequestException.
public sealed class GoogleHttp(IHttpClientFactory httpClients)
{
    private const int LongestErrorText = 300;

    public async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation)
    {
        try
        {
            return await httpClients.CreateClient(GoogleDriveIntegrationSetup.HttpClientName).SendAsync(request, cancellation);
        }
        catch (HttpRequestException error)
        {
            throw new GoogleRequestException(502, $"Google couldn't be reached: {error.Message}");
        }
        // HttpClient reports its own timeout as a cancellation; the caller's cancellation stays one.
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            throw new GoogleRequestException(504, "Google didn't answer in time.");
        }
    }

    public static async Task EnsureSuccessAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        if (response.IsSuccessStatusCode)
            return;

        var text = await response.Content.ReadAsStringAsync(cancellation);
        var shortText = text.Length > LongestErrorText ? text[..LongestErrorText] : text;

        throw new GoogleRequestException((int)response.StatusCode, $"Google answered {(int)response.StatusCode}: {shortText}");
    }

    public static async Task<T> ReadAsync<T>(HttpResponseMessage response, JsonSerializerOptions options, CancellationToken cancellation)
    {
        await EnsureSuccessAsync(response, cancellation);

        return await response.Content.ReadFromJsonAsync<T>(options, cancellation) ?? throw new GoogleRequestException(502, "Google returned an empty answer");
    }
}
