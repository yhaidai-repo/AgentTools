using System.Net;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Tests.Config;

public sealed class ConfigEndpointTests : IAsyncDisposable
{
    private const string Values = """{ "bus-connection": "synthetic" }""";

    private readonly TempFolder _folder = new();
    private WebApplication? _app;

    [Theory]
    [InlineData("GET", "/config/secrets")]
    [InlineData("GET", "/config/problems")]
    [InlineData("DELETE", "/config/secrets/dev/bus-connection")]
    public async Task A_manifest_of_the_old_layout_is_refused_and_nothing_changes(string method, string path)
    {
        using var client = await ClientAsync("""{ "hooks": { "shovel": { "command": "pwsh" } }, "resources": {} }""");

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("manifest.stage4.json", await response.Content.ReadAsStringAsync());
        Assert.Equal(Values, File.ReadAllText(Path.Combine(_folder.Path, "values.dev.json")));
    }

    [Fact]
    public async Task A_value_a_hook_reads_cannot_be_deleted()
    {
        using var client = await ClientAsync("""{ "hooks": { "shovel": { "command": "pwsh", "reads": ["bus-connection"] } }, "resources": {} }""");

        var listed = await client.GetAsync("/config/secrets");
        var deleted = await client.DeleteAsync("/config/secrets/dev/bus-connection");

        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, deleted.StatusCode);
        Assert.Contains("the manifest's hook shovel", await deleted.Content.ReadAsStringAsync());
    }

    private async Task<HttpClient> ClientAsync(string manifest)
    {
        _folder.Write("manifest.json", manifest);
        _folder.Write("values.dev.json", Values);

        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.Configure<DevHubOptions>(options => (options.ProjectDir, options.ValuesDir) = (_folder.Path, _folder.Path));
        builder.Services.AddSingleton<DevSecretsFiles>();
        builder.Services.AddSingleton<ConfigCatalog>();
        builder.Services.AddSingleton<ConfigProblems>();
        builder.Services.AddSingleton<ScriptRunner>();
        builder.Services.AddSingleton<ScriptCheck>();
        builder.Services.AddSingleton<ValuesFileWriter>();
        builder.Services.AddSingleton<SecretEditor>();
        builder.Services.AddSingleton<ConfigEditor>();
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddProblemDetails();
        _app = builder.Build();
        _app.MapConfigEndpoints();
        await _app.StartAsync();

        return new HttpClient { BaseAddress = new Uri(_app.Urls.First()) };
    }

    public async ValueTask DisposeAsync()
    {
        if (_app is not null)
            await _app.DisposeAsync();

        _folder.Dispose();
    }
}
