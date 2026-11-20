using System.Net;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Sources;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests.Sources;

// POST /repos/import through the real endpoint on Kestrel, whose own request body limit (30 MB) the endpoint must raise.
public sealed class SourceEndpointTests : IDisposable
{
    private const string Repo = "demo";
    private const int OverKestrelDefault = 31_000_000;

    private readonly GitFixture _git = new();
    private readonly List<WebApplication> _apps = [];

    [Fact]
    public async Task A_body_over_Kestrels_default_limit_reaches_the_importer()
    {
        var response = await PostAsync(new SourceImporterFactory(_git).Create(), OverKestrelDefault);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("verify", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task A_body_over_the_importers_limit_is_answered_with_413()
    {
        var importer = new SourceImporterFactory(_git).Create(maxBytes: 1_000_000);

        var response = await PostAsync(importer, 2_000_000);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    private async Task<HttpResponseMessage> PostAsync(SourceImporter importer, int bodyLength)
    {
        var app = await StartAsync(importer);
        var address = app.Urls.First();
        var query = $"repo={Repo}&base={_git.BaseSha}&sha={new string('c', 40)}";

        using var client = new HttpClient { BaseAddress = new Uri(address), Timeout = TimeSpan.FromMinutes(2) };

        return await client.PostAsync($"/repos/import?{query}", new ByteArrayContent(new byte[bodyLength]));
    }

    private async Task<WebApplication> StartAsync(SourceImporter importer)
    {
        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.AddSingleton(importer);
        builder.Services.AddProblemDetails();

        var app = builder.Build();

        app.MapSourceEndpoints();
        await app.StartAsync();
        _apps.Add(app);

        return app;
    }

    public void Dispose()
    {
        foreach (var app in _apps)
            app.DisposeAsync().AsTask().GetAwaiter().GetResult();

        _git.Dispose();
    }

    private sealed class SourceImporterFactory(GitFixture git)
    {
        public SourceImporter Create(long? maxBytes = null)
        {
            var projectDir = Path.Combine(git.Root, "project");
            var options = Options.Create(new DevHubOptions { ValuesDir = Path.Combine(git.Root, "values"), ProjectDir = projectDir });

            Directory.CreateDirectory(projectDir);
            File.WriteAllText(Path.Combine(projectDir, "map.json"), "{ \"repos\": { \"" + Repo + "\": \"" + git.HostRepo.Replace('\\', '/') + "\" } }");
            Environment.SetEnvironmentVariable("LOCAL_STACK_DIR", null);

            var branches = new LocalRepoBranches(new DevSecretsFiles(options));
            var folders = new StackFolders(options);
            var imported = new ImportedSources(folders, branches, NullLogger<ImportedSources>.Instance);

            return new SourceImporter(branches, imported, new SourceGit(folders), new StackOperationTracker(), new FakeStackProbe(), new StackGate(), TimeProvider.System) { MaxBytes = maxBytes ?? SourceImporter.MaxBundleBytes };
        }
    }
}
