using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using DevHub.AppHost.Health;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DevHub.AppHost.Tests.Health;

public sealed class HealthCheckTests
{
    private static Task<HealthCheckResult> Run(Microsoft.Extensions.Diagnostics.HealthChecks.IHealthCheck check) =>
        check.CheckHealthAsync(new HealthCheckContext());

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);

        listener.Start();

        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    [Fact]
    public async Task Process_IsHealthyForARunningProcessOnly()
    {
        var running = Process.GetCurrentProcess().ProcessName;

        Assert.Equal(HealthStatus.Healthy, (await Run(new ProcessHealthCheck(running))).Status);
        Assert.Equal(HealthStatus.Unhealthy, (await Run(new ProcessHealthCheck("no-such-process-devhub"))).Status);
    }

    [Fact]
    public async Task Tcp_IsHealthyWhileSomethingListens()
    {
        var port = FreePort();

        Assert.Equal(HealthStatus.Unhealthy, (await Run(new TcpPortHealthCheck(port))).Status);

        using var listener = new TcpListener(IPAddress.Loopback, port);

        listener.Start();

        Assert.Equal(HealthStatus.Healthy, (await Run(new TcpPortHealthCheck(port))).Status);
    }

    [Theory]
    [InlineData(200, false, HealthStatus.Healthy)]
    [InlineData(500, false, HealthStatus.Unhealthy)]
    [InlineData(500, true, HealthStatus.Healthy)]
    [InlineData(302, true, HealthStatus.Healthy)]
    public async Task Http_JudgesTheAnswerByTheStatusUnlessAnyAnswerCounts(int status, bool anyResponse, HealthStatus expected)
    {
        var port = FreePort();
        var prefix = $"http://localhost:{port}/";

        using var server = new HttpListener();

        server.Prefixes.Add(prefix);
        server.Start();

        var answered = Task.Run(async () =>
        {
            var context = await server.GetContextAsync();

            context.Response.StatusCode = status;
            context.Response.Close();
        });

        var result = await Run(new HttpUrlHealthCheck(() => new Uri(prefix), anyResponse));

        await answered;

        Assert.Equal(expected, result.Status);
    }

    [Fact]
    public async Task Http_IsUnhealthyWhenNothingAnswers()
    {
        var url = new Uri($"http://localhost:{FreePort()}/");

        Assert.Equal(HealthStatus.Unhealthy, (await Run(new HttpUrlHealthCheck(() => url, anyResponse: true))).Status);
    }

    [Fact]
    public async Task AllOf_NeedsEveryCheckAndNamesTheFirstFailure()
    {
        var port = FreePort();
        var running = Process.GetCurrentProcess().ProcessName;

        var failing = new AllOfHealthCheck([new ProcessHealthCheck(running), new TcpPortHealthCheck(port)]);
        var empty = new AllOfHealthCheck([]);

        var result = await Run(failing);

        Assert.Equal(HealthStatus.Unhealthy, result.Status);
        Assert.Contains($"Port {port}", result.Description);
        Assert.Equal(HealthStatus.Healthy, (await Run(empty)).Status);
    }
}
