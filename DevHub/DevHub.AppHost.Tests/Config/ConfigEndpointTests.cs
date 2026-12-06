using DevHub.AppHost.Manifest;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace DevHub.AppHost.Tests.Config;

public sealed class ConfigEndpointTests : IAsyncDisposable
{
    private const string Values = """{ "bus-connection": "synthetic" }""";
    private const string Map = """{ "repos": {}, "projects": {} }""";

    private const string ApiProject = "shop/Api/Api.csproj";
    private const string WorkerProject = "shop/Worker/Worker.csproj";
    private const string WebProject = "shop/Web/Web.csproj";

    private const string ManifestWithProjects = $$"""
        { "resources": {
            "api": { "type": "dotnet", "repo": "shop", "path": "Api/Api.csproj", "configProjects": ["{{ApiProject}}"] },
            "web": { "type": "dotnet", "configProjects": ["{{WebProject}}"] } } }
        """;

    private const string MapWithProjects = $$"""
        { "repos": { "shop": "{repo}" }, "projects": { "{{ApiProject}}": {}, "{{WorkerProject}}": {}, "{{WebProject}}": { "ConnectionStrings:bus": "bus-connection" } } }
        """;

    private readonly TempFolder _folder = new();
    private readonly TempFolder _repo = new();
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

    [Fact]
    public async Task Saving_an_app_unchanged_writes_nothing()
    {
        const string Manifest = """{ "resources": { "api": { "type": "dotnet", "note": "The API", "port": 9977 } } }""";

        using var client = await ClientAsync(Manifest);
        var mapFile = WriteMap(Map);
        var manifestFile = Path.Combine(_folder.Path, "manifest.json");
        var written = File.GetLastWriteTimeUtc(manifestFile);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { note = "The API", port = 9977 } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(Manifest, File.ReadAllText(manifestFile));
        Assert.Equal(written, File.GetLastWriteTimeUtc(manifestFile));
        Assert.Equal(Map, File.ReadAllText(mapFile));
    }

    [Fact]
    public async Task An_app_saves_in_a_project_without_a_map_file_and_no_map_file_is_made()
    {
        const string Manifest = """{ "resources": { "api": { "type": "dotnet", "port": 9977 } } }""";

        using var client = await ClientAsync(Manifest);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { port = 9978 } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Contains("9978", File.ReadAllText(Path.Combine(_folder.Path, "manifest.json")));
        Assert.False(File.Exists(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task A_project_no_app_lists_is_added_to_an_app_and_the_others_stay()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, WorkerProject } } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal([ApiProject, WorkerProject], ProjectsOf("api"));
        Assert.Equal([WebProject], ProjectsOf("web"));
    }

    [Fact]
    public async Task A_project_taken_off_an_app_keeps_its_settings_in_the_map_file()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var saved = await client.PutAsJsonAsync("/config/apps/web", new { fields = new { configProjects = Array.Empty<string>() } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal([], ProjectsOf("web"));
        Assert.Contains("bus-connection", File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task The_project_an_app_starts_cannot_be_taken_off_it_and_nothing_changes()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = Array.Empty<string>() } });

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("starts", await refused.Content.ReadAsStringAsync());
        Assert.Equal([ApiProject], ProjectsOf("api"));
    }

    [Fact]
    public async Task An_unchanged_project_list_writes_nothing()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        var mapFile = WriteMap(MapWithProjects);
        var manifestFile = Path.Combine(_folder.Path, "manifest.json");
        var written = File.GetLastWriteTimeUtc(manifestFile);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject } } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(written, File.GetLastWriteTimeUtc(manifestFile));
        Assert.Equal(Mapped(MapWithProjects), File.ReadAllText(mapFile));
    }

    [Fact]
    public async Task A_field_DevHub_does_not_edit_is_refused_and_nothing_changes()
    {
        const string Manifest = """{ "resources": { "api": { "type": "dotnet", "targets": {} } } }""";

        using var client = await ClientAsync(Manifest);

        WriteMap(Map);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { targets = new { orders = new { } } } });

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("targets", await refused.Content.ReadAsStringAsync());
        Assert.Equal(Manifest, File.ReadAllText(Path.Combine(_folder.Path, "manifest.json")));
    }

    [Fact]
    public async Task Adding_an_app_whose_name_is_taken_is_refused_and_nothing_changes()
    {
        const string Manifest = """{ "resources": { "redis": { "type": "container", "image": "redis:7" } } }""";

        using var client = await ClientAsync(Manifest);

        WriteMap(Map);

        var refused = await client.PutAsJsonAsync("/config/apps/redis", new { fields = new { type = "dotnet" }, isNew = true });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(Manifest, File.ReadAllText(Path.Combine(_folder.Path, "manifest.json")));
    }

    [Fact]
    public async Task A_save_without_fields_is_refused()
    {
        const string Manifest = """{ "resources": { "api": { "type": "dotnet" } } }""";

        using var client = await ClientAsync(Manifest);

        WriteMap(Map);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { });

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal(Manifest, File.ReadAllText(Path.Combine(_folder.Path, "manifest.json")));
    }

    [Fact]
    public async Task A_save_without_a_map_file_writes_one_the_stack_can_still_load()
    {
        const string Manifest = """{ "project": "demo", "resources": { "api": { "type": "dotnet", "path": "Api/Api.csproj" } } }""";

        using var client = await ClientAsync(Manifest);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { note = "The API" } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal("The API", ManifestLoader.Load(Path.Combine(_folder.Path, "manifest.json")).Manifest.Resources["api"].Note);
    }

    [Theory]
    [InlineData("""{ "projects": { "shop/Web/Web.csproj": {} } }""")]
    [InlineData("""{ "projects": { "shop/Web/Web.csproj": {} }, "repos": null }""")]
    public async Task A_map_without_repos_stays_loadable_after_a_save(string map)
    {
        using var client = await ClientAsync("""{ "project": "demo", "resources": { "web": { "type": "dotnet", "configProjects": ["shop/Web/Web.csproj"] } } }""");

        WriteMap(map);

        var saved = await client.PutAsJsonAsync("/config/apps/web", new { fields = new { note = "The web" } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Contains("web", ManifestLoader.Load(Path.Combine(_folder.Path, "manifest.json")).Manifest.Resources.Keys);
    }

    [Fact]
    public void A_map_file_written_with_null_repos_is_read_as_no_repos()
    {
        WriteMap("""{ "projects": {}, "repos": null }""");

        var path = _folder.Write("manifest.json", """{ "project": "demo", "resources": {} }""");

        Assert.Empty(ManifestLoader.Load(path).Manifest.Repos);
    }

    [Theory]
    [InlineData("""{ "repos": { "shop": "{repo}" } }""")]
    [InlineData("""{ "repos": { "shop": "{repo}" }, "projects": null }""")]
    public async Task A_map_without_projects_takes_the_project_an_app_is_given(string map)
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(map);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, WorkerProject } } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Contains(WorkerProject, File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task A_project_is_refused_with_a_message_when_there_is_no_map_file()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, WorkerProject } } });

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.False(File.Exists(Path.Combine(_folder.Path, "map.json")));
    }

    [Theory]
    [InlineData("", "not valid JSON")]
    [InlineData("{ \"projects\": ", "not valid JSON")]
    [InlineData("[]", "must hold a JSON object")]
    [InlineData("""{ "projects": {}, /* why */ "repos": {} }""", "comments or trailing commas")]
    public async Task A_map_file_the_UI_cannot_write_back_is_refused_with_its_reason(string map, string reason)
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(map);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { note = "x" } });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains(reason, await refused.Content.ReadAsStringAsync());
        Assert.Equal(map, File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task A_missing_manifest_is_refused_with_a_message_instead_of_failing()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        File.Delete(Path.Combine(_folder.Path, "manifest.json"));

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { note = "x" } });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("manifest.json is missing", await refused.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task A_project_listed_twice_is_refused_and_nothing_changes()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, WorkerProject, WorkerProject } } });

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal([ApiProject], ProjectsOf("api"));
    }

    [Fact]
    public async Task A_project_another_app_lists_is_refused_and_nothing_changes()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var refused = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, WebProject } } });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("web", await refused.Content.ReadAsStringAsync());
        Assert.Equal([ApiProject], ProjectsOf("api"));
        Assert.Equal([WebProject], ProjectsOf("web"));
    }

    [Fact]
    public async Task Project_names_are_stored_without_their_spaces_in_both_files()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { configProjects = new[] { ApiProject, $"  {WorkerProject} " } } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal([ApiProject, WorkerProject], ProjectsOf("api"));
        Assert.Contains($"\"{WorkerProject}\"", File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task A_project_the_app_already_lists_is_not_checked_or_added_to_the_map_again()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap("""{ "repos": { "shop": "{repo}" }, "projects": {} }""");

        var saved = await client.PutAsJsonAsync("/config/apps/api", new { fields = new { note = "x", configProjects = new[] { ApiProject } } });

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.DoesNotContain(ApiProject, File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Fact]
    public async Task The_scripts_really_check_a_change_and_refuse_one_that_adds_an_error()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var refused = await client.PutAsJsonAsync("/config/settings", new { project = WebProject, key = "ConnectionStrings:cache", valueName = "no-such-value" });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("the scripts would refuse it", await refused.Content.ReadAsStringAsync());
        Assert.DoesNotContain("no-such-value", File.ReadAllText(Path.Combine(_folder.Path, "map.json")));
    }

    [Theory]
    [InlineData("""{ "configProjects": "shop/Worker/Worker.csproj" }""")]
    [InlineData("""{ "configProjects": [1, 2] }""")]
    [InlineData("""{ "dependsOn": { "web": true } }""")]
    [InlineData("""{ "env": ["A=1"] }""")]
    [InlineData("""{ "hooks": "use-local-patches" }""")]
    [InlineData("""{ "port": "7001" }""")]
    [InlineData("""{ "consumesBus": "yes" }""")]
    public async Task A_field_of_the_wrong_shape_is_refused_and_the_apps_stay_readable(string fields)
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var refused = await client.PutAsync("/config/apps/api", JsonContent.Create(JsonNode.Parse($$"""{ "fields": {{fields}} }""")));

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("wrong shape", await refused.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/config/apps")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/config/dependencies")).StatusCode);
    }

    [Fact]
    public async Task Fields_of_the_right_shape_are_saved_and_null_removes_a_field()
    {
        using var client = await ClientAsync(ManifestWithProjects);

        WriteMap(MapWithProjects);

        var saved = await client.PutAsync("/config/apps/api", JsonContent.Create(JsonNode.Parse("""{ "fields": { "note": "The API", "port": 7001, "consumesBus": false, "args": ["--x"], "env": { "A": "1" }, "launchProfile": null } }""")));

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    }

    // The map names a real folder of csproj files, as the scripts' check needs: the repo of the test.
    private string WriteMap(string map) => _folder.Write("map.json", Mapped(map));

    private string Mapped(string map) => map.Replace("{repo}", _repo.Path.Replace(Path.DirectorySeparatorChar, '/'));

    private string[] ProjectsOf(string app)
    {
        var manifest = JsonNode.Parse(File.ReadAllText(Path.Combine(_folder.Path, "manifest.json")))!;

        return (manifest["resources"]![app]!["configProjects"] as JsonArray ?? []).Select(project => project!.ToString()).ToArray();
    }

    private async Task<HttpClient> ClientAsync(string manifest)
    {
        _folder.Write("manifest.json", manifest);
        _folder.Write("values.dev.json", Values);
        _folder.Write("values.local.json", Values);

        foreach (var project in new[] { "Api", "Worker", "Web" })
        {
            _repo.Write($"{project}/{project}.csproj", $"<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><UserSecretsId>test-{project}</UserSecretsId></PropertyGroup></Project>");
        }


        var builder = WebApplication.CreateBuilder();

        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.Configure<DevHubOptions>(options => (options.ProjectDir, options.ValuesDir, options.ScriptsDir) = (_folder.Path, _folder.Path, ToolFolder.Path));
        builder.Services.AddSingleton<DevSecretsFiles>();
        builder.Services.AddSingleton<ConfigCatalog>();
        builder.Services.AddSingleton<LaunchProfiles>();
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
        _repo.Dispose();
    }
}
