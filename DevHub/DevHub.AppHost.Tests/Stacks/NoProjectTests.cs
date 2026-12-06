using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DevHub.AppHost.Tests.Stacks;

// A new dev-secrets store has no project: DevHub runs, lists nothing and says how to add the first one.
public sealed class NoProjectTests : IAsyncDisposable
{
    private const string FirstManifest = """
        { "project": "first", "resources": { "site": { "type": "node", "path": "site", "port": 7101 } } }
        """;

    private readonly StackHarness _harness = new(hasProjects: false);
    private WebApplication? _app;
    private HttpClient? _client;

    [Fact]
    public void DevHub_starts_without_a_project_but_not_with_a_folder_that_has_no_manifest()
    {
        var folderWithoutManifest = new DevHubOptions { ProjectDir = _harness.Options.ValuesDir };

        Assert.True(_harness.Options.CanStartWithProjectDir);
        Assert.False(folderWithoutManifest.CanStartWithProjectDir);
    }

    [Fact]
    public async Task It_is_healthy_and_lists_no_service_and_no_stack()
    {
        var client = await ClientAsync();

        var health = await client.GetAsync("/health");
        var services = await client.GetStringAsync("/services");
        var summaries = await client.GetStringAsync("/stacks");

        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal("[]", services);
        Assert.Equal("[]", summaries);
        Assert.Empty(_harness.Get<StackRegistry>().All);
    }

    [Theory]
    [InlineData("GET", "/stack")]
    [InlineData("DELETE", "/stack")]
    [InlineData("GET", "/stack/logs/api")]
    [InlineData("POST", "/stack/services/api/start")]
    [InlineData("POST", "/stack/services/api/stop")]
    [InlineData("POST", "/stack/services/api/restart")]
    [InlineData("GET", "/repos/branch?repo=shop&branch=main")]
    public async Task A_stack_call_says_how_to_add_the_first_project(string method, string url)
    {
        var client = await ClientAsync();

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), url));

        await AssertNoProjectProblemAsync(response);
    }

    [Fact]
    public async Task A_start_says_how_to_add_the_first_project()
    {
        var client = await ClientAsync();

        var response = await client.PostAsJsonAsync("/stack", new { services = new[] { "api" } });

        await AssertNoProjectProblemAsync(response);
        Assert.Empty(_harness.Cli.Calls);
    }

    [Fact]
    public async Task The_configuration_shows_no_app_warns_and_writes_nothing()
    {
        var client = await ClientAsync();

        var apps = await client.GetStringAsync("/config/apps");
        var secrets = await client.GetAsync("/config/secrets");
        var problems = await client.GetStringAsync("/config/problems");
        var saved = await client.PutAsJsonAsync("/config/projects", new SaveProjectRequest("shop/Api.csproj", "api"));

        Assert.Equal("[]", apps);
        Assert.Equal(HttpStatusCode.OK, secrets.StatusCode);
        Assert.Contains("No project set up yet", problems);
        await AssertNoProjectProblemAsync(saved);
        Assert.False(File.Exists("manifest.json"));
        Assert.False(Directory.Exists(Path.Combine(_harness.Options.ValuesDir, "projects")));
    }

    [Fact]
    public async Task The_first_project_appears_by_name_at_once_and_as_the_default_after_a_restart()
    {
        var folder = Path.Combine(_harness.Options.ValuesDir, "projects", "first");

        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "manifest.json"), FirstManifest);

        var byName = _harness.Stacks.GetServices("first");
        _harness.Options.ProjectDir = folder;
        using var restarted = _harness.Restarted();
        var byDefault = restarted.GetRequiredService<StackService>().GetServices(null);

        Assert.Equal(["site"], byName.Value!.Select(service => service.Name));
        Assert.Equal(["site"], byDefault.Value!.Select(service => service.Name));
        Assert.Equal(["first"], restarted.GetRequiredService<StackRegistry>().All.Select(stack => stack.Key));
    }

    private async Task AssertNoProjectProblemAsync(HttpResponseMessage response)
    {
        var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(_harness.Options.NoProjectYet, problem.GetProperty("detail").GetString());
        Assert.Contains("/projects/<key>/manifest.json", _harness.Options.NoProjectYet);
    }

    private async Task<HttpClient> ClientAsync()
    {
        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.AddSingleton<IOptions<DevHubOptions>>(Options.Create(_harness.Options));
        builder.Services.AddSingleton(_harness.Get<StackService>());
        builder.Services.AddSingleton(_harness.Get<ServiceOperations>());
        builder.Services.AddSingleton(_harness.Get<StackRegistry>());
        builder.Services.AddSingleton(_harness.Get<DevSecretsFiles>());
        builder.Services.AddSingleton<ScriptRunner>();
        builder.Services.AddSingleton<ScriptCheck>();
        builder.Services.AddSingleton<ConfigCatalog>();
        builder.Services.AddSingleton<LaunchProfiles>();
        builder.Services.AddSingleton<ConfigProblems>();
        builder.Services.AddSingleton<ValuesFileWriter>();
        builder.Services.AddSingleton<SecretEditor>();
        builder.Services.AddSingleton<ConfigEditor>();
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddProblemDetails();
        builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
        _app = builder.Build();
        _app.MapStackEndpoints();
        _app.MapServiceEndpoints();
        _app.MapConfigEndpoints();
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
