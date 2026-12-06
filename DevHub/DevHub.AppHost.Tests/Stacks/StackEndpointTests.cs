using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DevHub.AppHost.Tests.Stacks;

// The HTTP contract PowerLoom's client calls, over Kestrel: the project argument and the service operations.
public sealed class StackEndpointTests : IAsyncDisposable
{
    private readonly StackHarness _harness = new();
    private WebApplication? _app;
    private HttpClient? _client;

    [Fact]
    public async Task A_project_runs_and_is_driven_through_the_endpoints()
    {
        var client = await ClientAsync();

        var services = await client.GetStringAsync("/services?project=other");
        var started = await client.PostAsJsonAsync("/stack", new { services = new[] { "api" }, owner = "powerloom-run-1" });

        await _harness.Shop.Work;

        var summaries = JsonDocument.Parse(await client.GetStringAsync("/stacks")).RootElement;
        var switched = await client.PostAsJsonAsync("/stack/services/api/switch", new { dependency = "orders", target = "dev", owner = "powerloom-run-1" });

        await _harness.Shop.Work;

        var status = JsonDocument.Parse(await client.GetStringAsync("/stack?project=shop")).RootElement;
        var restarted = await client.PostAsync("/stack/services/api/restart?owner=powerloom-run-1", null);

        await _harness.Shop.Work;

        var stoppedService = await client.PostAsync("/stack/services/api/stop?owner=powerloom-run-1", null);

        await _harness.Shop.Work;

        var startedService = await client.PostAsync("/stack/services/api/start?owner=powerloom-run-1", null);

        await _harness.Shop.Work;

        var log = await client.GetStringAsync("/stack/logs/api?lines=5&error=false&project=shop");
        var refused = await client.DeleteAsync("/stack?owner=someone");
        var stopped = await client.DeleteAsync("/stack?owner=powerloom-run-1&project=shop");

        Assert.Contains("\"site\"", services);
        Assert.Equal(HttpStatusCode.Accepted, started.StatusCode);
        Assert.Equal(1, summaries.GetArrayLength());
        Assert.Equal("shop", summaries[0].GetProperty("project").GetString());
        Assert.Equal("ready", summaries[0].GetProperty("phase").GetString());
        Assert.Equal("powerloom-run-1", summaries[0].GetProperty("owner").GetString());
        Assert.Equal(JsonValueKind.String, summaries[0].GetProperty("expiresAt").ValueKind);
        Assert.Equal(HttpStatusCode.Accepted, switched.StatusCode);
        Assert.Equal("ready", status.GetProperty("phase").GetString());
        Assert.Equal("shop", status.GetProperty("project").GetString());
        Assert.Equal("dev", status.GetProperty("services")[0].GetProperty("targets").GetProperty("orders").GetString());
        Assert.Equal(HttpStatusCode.Accepted, restarted.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, stoppedService.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, startedService.StatusCode);
        Assert.Contains("api out", log);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(HttpStatusCode.OK, stopped.StatusCode);
        Assert.Contains("\"output\"", await stopped.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("GET", "/stack")]
    [InlineData("DELETE", "/stack")]
    [InlineData("POST", "/stack/services/api/start")]
    public async Task A_failing_CLI_is_a_503_problem_without_the_dashboard_token(string method, string url)
    {
        var client = await ClientAsync();

        await client.PostAsJsonAsync("/stack", new { services = new[] { "api" } });
        await _harness.Shop.Work;
        _harness.Cli.PsFails = true;

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), url));
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("aspire ps failed", body);
        Assert.DoesNotContain(FakeAspireCli.DashboardToken, body);
    }

    [Fact]
    public async Task The_dashboard_link_with_its_token_comes_only_from_its_own_call()
    {
        var client = await ClientAsync();

        await client.PostAsJsonAsync("/stack", new { services = new[] { "api" } });
        await _harness.Shop.Work;

        var dashboard = await client.GetFromJsonAsync<StackDashboard>("/stack/dashboard?project=shop");
        var status = await client.GetStringAsync("/stack?project=shop");
        var summaries = await client.GetStringAsync("/stacks");

        Assert.Equal($"http://localhost:1234/login?t={FakeAspireCli.DashboardToken}", dashboard!.Url);
        Assert.DoesNotContain(FakeAspireCli.DashboardToken, status);
        Assert.DoesNotContain(FakeAspireCli.DashboardToken, summaries);
    }

    [Fact]
    public async Task Without_a_running_AppHost_the_dashboard_call_says_what_to_do()
    {
        var client = await ClientAsync();

        var response = await client.GetAsync("/stack/dashboard?project=shop");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("aspire ps shows no dashboard for shop. Stop the stack and start it again.", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/stack/dashboard?project=nope")]
    [InlineData("/services?project=nope")]
    [InlineData("/stack?project=nope")]
    [InlineData("/stack/logs/api?project=nope")]
    [InlineData("/repos/branch?repo=shop&branch=main&project=nope")]
    public async Task An_unknown_project_is_a_404_problem(string url)
    {
        var client = await ClientAsync();

        var response = await client.GetAsync(url);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("No project nope", await response.Content.ReadAsStringAsync());
    }

    private async Task<HttpClient> ClientAsync()
    {
        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.AddSingleton(_harness.Get<StackService>());
        builder.Services.AddSingleton(_harness.Get<ServiceOperations>());
        builder.Services.AddSingleton(_harness.Get<StackRegistry>());
        builder.Services.AddProblemDetails();
        builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
        _app = builder.Build();
        _app.MapStackEndpoints();
        _app.MapServiceEndpoints();
        await _app.StartAsync();
        _client = new HttpClient { BaseAddress = new Uri(_app.Urls.First()) };

        return _client;
    }

    public async ValueTask DisposeAsync()
    {
        _client?.Dispose();

        if (_app is not null)
            await _app.DisposeAsync();

        _harness.Dispose();
    }
}
