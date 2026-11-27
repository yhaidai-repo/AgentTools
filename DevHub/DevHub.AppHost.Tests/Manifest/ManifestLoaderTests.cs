using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;
using DevHub.AppHost.Tests.Support;
using Microsoft.Extensions.Configuration;

namespace DevHub.AppHost.Tests.Manifest;

public sealed class ManifestLoaderTests
{
    private const string Minimal = """
        {
          "project": "demo",
          "resources": {
            "api": { "type": "dotnet", "path": "Api/Api.csproj" }
          }
        }
        """;

    [Fact]
    public void Load_ReadsTypeCaseInsensitivelyAndAppliesDefaults()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", Minimal);

        var loaded = ManifestLoader.Load(path);

        var api = loaded.Manifest.Resources["api"];

        Assert.Equal(ResourceType.Dotnet, api.Type);
        Assert.True(api.Build);
        Assert.Empty(api.DependsOn);
        Assert.Equal(folder.Path, loaded.Directory);
    }

    [Fact]
    public void Load_UsesTheGivenEnvironmentBeforeTheManifestDefault()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", """{ "project": "demo", "defaultEnvironment": "dev" }""");

        Assert.Equal("dev", ManifestLoader.Load(path).Environment);
        Assert.Equal("stage", ManifestLoader.Load(path, "stage").Environment);
    }

    [Fact]
    public void Load_FallsBackToTheLocalEnvironment()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", Minimal);

        Assert.Equal("local", ManifestLoader.Load(path).Environment);
    }

    [Fact]
    public void Load_AddsTheReposOfMapJsonAndKeepsTheManifestOnesOnTop()
    {
        using var folder = new TempFolder();
        folder.Write("map.json", """{ "projects": {}, "repos": { "one": "C:/one", "two": "C:/two" } }""");

        var path = folder.Write("manifest.json", """{ "project": "demo", "repos": { "two": "C:/other", "three": "C:/three" } }""");

        var repos = ManifestLoader.Load(path).Manifest.Repos;

        Assert.Equal("C:/one", repos["one"]);
        Assert.Equal("C:/other", repos["two"]);
        Assert.Equal("C:/three", repos["three"]);
    }

    [Fact]
    public void Load_ReplacesTheReposTheRunOverrides()
    {
        using var folder = new TempFolder();
        folder.Write("map.json", """{ "projects": {}, "repos": { "one": "C:/one", "two": "C:/two" } }""");

        var path = folder.Write("manifest.json", """{ "project": "demo" }""");

        var repos = ManifestLoader.Load(path, repoOverrides: new Dictionary<string, string> { ["two"] = "C:/two-wt/x" }).Manifest.Repos;

        Assert.Equal("C:/one", repos["one"]);
        Assert.Equal("C:/two-wt/x", repos["two"]);
    }

    [Fact]
    public void Load_RefusesAnOverrideOfARepoTheProjectDoesNotHave()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", Minimal);

        var exception = Assert.Throws<InvalidOperationException>(() => ManifestLoader.Load(path, repoOverrides: new Dictionary<string, string> { ["nowhere"] = "C:/x" }));

        Assert.Contains("nowhere", exception.Message);
    }

    [Fact]
    public void RepoOverrides_AreReadFromTheJsonSetting()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["repos"] = """{"one":"C:/one-wt"}""" }).Build();

        Assert.Equal("C:/one-wt", ManifestLocation.RepoOverrides(configuration)["one"]);
    }

    [Fact]
    public void Load_ReadsHooksAsNamesOrObjects()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", """
            {
              "project": "demo",
              "hooks": { "patch": { "command": "pwsh", "reads": [] }, "cache": { "command": "deno", "reads": [] } },
              "resources": {
                "api": {
                  "type": "dotnet",
                  "path": "Api/Api.csproj",
                  "hooks": {
                    "beforeStart": ["patch", { "name": "cache", "path": "Api/Scripts" }],
                    "afterStop": ["patch"]
                  }
                }
              }
            }
            """);

        var hooks = ManifestLoader.Load(path).Manifest.Resources["api"].Hooks;

        Assert.Equal("patch", hooks.BeforeStart[0].Name);
        Assert.Null(hooks.BeforeStart[0].Path);
        Assert.Equal("Api/Scripts", hooks.BeforeStart[1].Path);
        Assert.Empty(hooks.AfterStart);
        Assert.Single(hooks.AfterStop);
    }

    [Fact]
    public void Load_ReadsHealthPortsAndMountsOfAContainer()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", """
            {
              "project": "demo",
              "resources": {
                "broker": {
                  "type": "container",
                  "path": "broker:4",
                  "port": 5673,
                  "targetPort": 5672,
                  "extraPorts": { "management": { "port": 15673, "targetPort": 15672 } },
                  "mounts": [ { "source": "conf/a.conf", "target": "/etc/a.conf" } ],
                  "health": { "tcp": 5673 }
                }
              }
            }
            """);

        var broker = ManifestLoader.Load(path).Manifest.Resources["broker"];

        Assert.Equal(5672, broker.TargetPort);
        Assert.Equal(15672, broker.ExtraPorts["management"].TargetPort);
        Assert.True(broker.Mounts[0].ReadOnly);
        Assert.Equal(5673, broker.Health!.Tcp);
    }

    [Fact]
    public void Load_MergesMapSettingsIntoTheResourcesEnvironment()
    {
        using var folder = new TempFolder();
        folder.Write("map.json", """{ "projects": { "repo/Api/Api.csproj": { "ConnectionStrings:db": "api-db" } }, "repos": {} }""");

        var path = folder.Write("manifest.json", """
            {
              "project": "demo",
              "resources": {
                "api": { "type": "dotnet", "path": "Api/Api.csproj", "configProjects": ["repo/Api/Api.csproj"] }
              }
            }
            """);

        var env = ManifestLoader.Load(path).Manifest.Resources["api"].Env;

        Assert.Equal("@values:api-db", env["ConnectionStrings__db"]);
    }

    [Fact]
    public void Load_RefusesAMissingFile()
    {
        Assert.Throws<FileNotFoundException>(() => ManifestLoader.Load(Path.Combine(Path.GetTempPath(), "devhub-missing", "manifest.json")));
    }

    [Fact]
    public void Load_ListsEveryProblemOfAnInvalidManifest()
    {
        using var folder = new TempFolder();
        var path = folder.Write("manifest.json", """
            { "resources": { "api": { "type": "dotnet", "path": "", "repo": "nowhere" } } }
            """);

        var exception = Assert.Throws<InvalidOperationException>(() => ManifestLoader.Load(path));

        Assert.Contains("'project' is missing", exception.Message);
        Assert.Contains("neither a 'path' to start nor 'configProjects'", exception.Message);
        Assert.Contains("repo 'nowhere'", exception.Message);
    }
}
