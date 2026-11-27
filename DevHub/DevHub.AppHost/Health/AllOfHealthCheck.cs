using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

// Healthy when every check is; otherwise unhealthy with what the first failing one says.
internal sealed class AllOfHealthCheck(IReadOnlyList<IHealthCheck> checks) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        foreach (var check in checks)
        {
            var result = await check.CheckHealthAsync(context, cancellationToken);

            if (result.Status != HealthStatus.Healthy)
            {
                return result;
            }
        }

        return HealthCheckResult.Healthy();
    }
}
