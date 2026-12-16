using System.Diagnostics;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OpenTelemetry;
using OpenTelemetry.Trace;
using PowerLoom.Infrastructure.Telemetry;
using Testcontainers.PostgreSql;

namespace PowerLoom.Api.Tests.Telemetry;

// The sampler reads what ASP.NET Core, HttpClient and Npgsql do as a span starts, so a real one of each runs here. Other
// tests share the process and its spans: these are told apart by their database and port.
public sealed class TelemetrySetupTests : IAsyncLifetime
{
    private const string Database = "tracing_test";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:16-alpine").WithDatabase(Database).Build();
    private readonly CollectingActivityProcessor _processor = new();

    public Task InitializeAsync() => _postgres.StartAsync();

    public async Task DisposeAsync() => await _postgres.DisposeAsync();

    [Fact]
    public async Task Only_the_kept_requests_and_their_database_calls_are_exported()
    {
        await using var database = NpgsqlDataSource.Create(_postgres.GetConnectionString());
        await using var app = await StartAppAsync(database);
        var address = new Uri(app.Urls.First());

        await QueryAsync(database);
        await CallAsync(address, "/health");
        await CallAsync(address, "/api/status");
        await CallAsync(address, "/api/kept");

        var requests = await WaitForRequestsAsync(address.Port);
        var request = Assert.Single(requests);
        var queries = _processor.Exported.Where(IsOwnQuery).ToArray();

        Assert.Equal("/api/kept", request.GetTagItem("url.path"));
        Assert.NotEmpty(queries);
        Assert.All(queries, query => Assert.Equal(request.TraceId, query.TraceId));
    }

    [Fact]
    public async Task Every_start_reports_the_same_instance()
    {
        await using var database = NpgsqlDataSource.Create(_postgres.GetConnectionString());
        await using var app = await StartAppAsync(database);

        var attributes = _processor.ParentProvider!.GetResource().Attributes;

        Assert.Contains(new KeyValuePair<string, object>("service.instance.id", "api"), attributes);
    }

    private async Task<WebApplication> StartAppAsync(NpgsqlDataSource database)
    {
        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"] = "http://127.0.0.1:1";
        builder.AddPowerLoomTelemetry();
        builder.Services.ConfigureOpenTelemetryTracerProvider(tracing => tracing.AddProcessor(_processor));

        var app = builder.Build();

        app.MapGet("/health", () => QueryAsync(database));
        app.MapGet("/api/status", () => QueryAsync(database));
        app.MapGet("/api/kept", () => QueryAsync(database));

        await app.StartAsync();

        return app;
    }

    private static async Task QueryAsync(NpgsqlDataSource database)
    {
        await using var command = database.CreateCommand("select 1");

        await command.ExecuteScalarAsync();
    }

    // No traceparent, as from the Node services and Docker's healthcheck: the request's span is a root.
    private static async Task CallAsync(Uri address, string path)
    {
        using var client = new HttpClient(new SocketsHttpHandler { ActivityHeadersPropagator = null });
        using var response = await client.GetAsync(new Uri(address, path));

        response.EnsureSuccessStatusCode();
    }

    // The server ends a request's span after the client already has the response.
    private async Task<Activity[]> WaitForRequestsAsync(int port)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        Activity[] requests;

        do
        {
            await Task.Delay(TimeSpan.FromMilliseconds(50), deadline.Token);
            requests = _processor.Exported.Where(activity => IsServerSpanOn(activity, port)).ToArray();
        }
        while (requests.Length == 0);

        return requests;
    }

    private static bool IsServerSpanOn(Activity activity, int port) =>
        activity.Kind == ActivityKind.Server && Equals(activity.GetTagItem("server.port"), port);

    private static bool IsOwnQuery(Activity activity) =>
        activity.Source.Name == "Npgsql" && Equals(activity.GetTagItem("db.namespace"), Database);
}
