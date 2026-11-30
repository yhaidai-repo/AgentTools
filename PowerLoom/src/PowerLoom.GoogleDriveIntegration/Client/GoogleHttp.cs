using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.GoogleDriveIntegration.Client;

// How every Google call goes out and comes back: a refusal, an unreachable Google and a timeout are all GoogleRequestException.
public sealed class GoogleHttp(IHttpClientFactory httpClients, ILogger<GoogleHttp>? logger = null)
{
    private readonly ILogger _logger = logger ?? NullLogger<GoogleHttp>.Instance;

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

    public async Task EnsureSuccessAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        if (response.IsSuccessStatusCode)
            return;

        var status = (int)response.StatusCode;
        var body = await response.Content.ReadAsStringAsync(cancellation);
        var answer = GoogleErrorReader.Read(status, body, response.RequestMessage?.RequestUri);

        // The full body stays in the log; the user reads the plain sentence.
        _logger.LogWarning("google: {Method} {Path} answered {Status}: {Body}", response.RequestMessage?.Method, response.RequestMessage?.RequestUri?.AbsolutePath, status, body);

        throw new GoogleRequestException(status, answer.Message, answer.ActivationUrl);
    }

    public async Task<T> ReadAsync<T>(HttpResponseMessage response, JsonSerializerOptions options, CancellationToken cancellation)
    {
        await EnsureSuccessAsync(response, cancellation);

        return await response.Content.ReadFromJsonAsync<T>(options, cancellation) ?? throw new GoogleRequestException(502, "Google returned an empty answer");
    }
}
