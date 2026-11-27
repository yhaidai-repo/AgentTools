using System.Diagnostics;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

internal sealed class ProcessHealthCheck(string processName) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        var processes = Process.GetProcessesByName(processName);

        try
        {
            return Task.FromResult(processes.Length > 0
                ? HealthCheckResult.Healthy()
                : HealthCheckResult.Unhealthy($"Process '{processName}' is not running."));
        }
        finally
        {
            Array.ForEach(processes, process => process.Dispose());
        }
    }
}
