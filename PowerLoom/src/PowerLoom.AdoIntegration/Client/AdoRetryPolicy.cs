using System.Net;

namespace PowerLoom.AdoIntegration.Client;

// Retries what a moment later usually fixes when talking to Azure DevOps: a dropped or refused connection, a timeout, and
// 429 / 502 / 503 / 504. Everything else (a bad token, a missing item) is answered at once. A server's Retry-After is honoured,
// within MaxWait, so one slow call can't hold a sync for minutes.
public sealed class AdoRetryPolicy(int maxAttempts, TimeSpan firstWait, Func<TimeSpan, CancellationToken, Task>? wait = null)
{
    public const int DefaultAttempts = 4;
    public static readonly TimeSpan DefaultFirstWait = TimeSpan.FromMilliseconds(500);
    public static readonly TimeSpan MaxWait = TimeSpan.FromSeconds(30);

    public static AdoRetryPolicy Default { get; } = new(DefaultAttempts, DefaultFirstWait);

    private readonly Func<TimeSpan, CancellationToken, Task> _wait = wait ?? Task.Delay;

    public async Task<HttpResponseMessage> SendAsync(HttpClient http, Func<HttpRequestMessage> create, CancellationToken cancellation)
    {
        for (var attempt = 1; attempt < maxAttempts; attempt++)
        {
            var (response, failure) = await TrySendAsync(http, create, cancellation);

            if (failure is null && !IsTransient(response!.StatusCode))
                return response;

            var pause = WaitBefore(attempt, response);

            response?.Dispose();
            await _wait(pause, cancellation);
        }

        return await SendLastAsync(http, create, cancellation);
    }

    public static bool IsTransient(HttpStatusCode status) => status is HttpStatusCode.TooManyRequests or HttpStatusCode.BadGateway or HttpStatusCode.ServiceUnavailable or HttpStatusCode.GatewayTimeout;

    private async Task<HttpResponseMessage> SendLastAsync(HttpClient http, Func<HttpRequestMessage> create, CancellationToken cancellation)
    {
        var (response, failure) = await TrySendAsync(http, create, cancellation);

        if (failure is not null)
            throw new AdoRequestException(0, $"Azure DevOps is unreachable after {maxAttempts} attempt(s): {failure.Message}");

        if (!IsTransient(response!.StatusCode))
            return response;

        var status = (int)response.StatusCode;

        response.Dispose();

        throw new AdoRequestException(status, $"Azure DevOps kept answering {status} after {maxAttempts} attempt(s)");
    }

    // A timeout is a TaskCanceledException that nobody asked for.
    private static async Task<(HttpResponseMessage? Response, Exception? Failure)> TrySendAsync(HttpClient http, Func<HttpRequestMessage> create, CancellationToken cancellation)
    {
        try
        {
            using var request = create();

            return (await http.SendAsync(request, cancellation), null);
        }
        catch (Exception error) when (error is HttpRequestException or IOException || error is TaskCanceledException && !cancellation.IsCancellationRequested)
        {
            return (null, error);
        }
    }

    private TimeSpan WaitBefore(int attempt, HttpResponseMessage? response)
    {
        var asked = RetryAfterOf(response);
        var backoff = TimeSpan.FromTicks(firstWait.Ticks << (attempt - 1));

        var pause = asked ?? backoff;

        return pause < TimeSpan.Zero ? TimeSpan.Zero : Min(pause, MaxWait);
    }

    private static TimeSpan? RetryAfterOf(HttpResponseMessage? response)
    {
        var header = response?.Headers.RetryAfter;

        if (header?.Delta is { } delta)
            return delta;

        return header?.Date is { } date ? date - DateTimeOffset.UtcNow : null;
    }

    private static TimeSpan Min(TimeSpan a, TimeSpan b) => a < b ? a : b;
}
