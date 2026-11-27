using System.Net.Sockets;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Health;

internal sealed class TcpPortHealthCheck(int port) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        using var client = new TcpClient();

        try
        {
            await client.ConnectAsync("localhost", port, cancellationToken);

            return HealthCheckResult.Healthy();
        }
        catch (SocketException exception)
        {
            return HealthCheckResult.Unhealthy($"Port {port} does not accept connections: {exception.Message}");
        }
    }
}
