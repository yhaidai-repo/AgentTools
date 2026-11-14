using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

// Polls a URL. The URL is read on each check: it may come from a values file that is read late.
// A local dev certificate is accepted: this only decides whether a resource is up.
internal sealed class HttpUrlHealthCheck(Func<Uri> url, bool anyResponse) : IHealthCheck
{
    private static readonly HttpClient Client = new(new SocketsHttpHandler
    {
        SslOptions = { RemoteCertificateValidationCallback = (_, _, _, _) => true },
    })
    {
        Timeout = TimeSpan.FromSeconds(3),
    };

    public HttpUrlHealthCheck(Uri url) : this(() => url, anyResponse: false)
    {
    }

    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        var target = url();

        try
        {
            using var response = await Client.GetAsync(target, cancellationToken);

            return anyResponse || response.IsSuccessStatusCode
                ? HealthCheckResult.Healthy()
                : HealthCheckResult.Unhealthy($"{target} answered {(int)response.StatusCode}.");
        }
        catch (HttpRequestException exception)
        {
            return HealthCheckResult.Unhealthy($"{target} not reachable: {exception.Message}");
        }
        catch (TaskCanceledException)
        {
            return HealthCheckResult.Unhealthy($"{target} timed out.");
        }
    }
}
