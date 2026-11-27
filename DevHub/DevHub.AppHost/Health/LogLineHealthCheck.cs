using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

// Healthy when the resource's log shows the text. Aspire keeps the log lines of a run, so each check reads them again.
internal sealed class LogLineHealthCheck(ResourceLoggerService logs, string resourceName, string text) : IHealthCheck
{
    private static readonly TimeSpan ReadWindow = TimeSpan.FromMilliseconds(500);

    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        return await LogShowsText(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy($"The log of '{resourceName}' does not show '{text}' yet.");
    }

    // The watch replays the buffered lines first and then waits for new ones: read for a moment only.
    private async Task<bool> LogShowsText(CancellationToken cancellationToken)
    {
        using var window = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

        window.CancelAfter(ReadWindow);

        try
        {
            await foreach (var batch in logs.WatchAsync(resourceName).WithCancellation(window.Token))
            {
                if (batch.Any(line => line.Content.Contains(text, StringComparison.Ordinal)))
                {
                    return true;
                }
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
        }

        return false;
    }
}
