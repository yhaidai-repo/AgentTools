using DevHub.AppHost.Hosting;
using DevHub.AppHost.Tests.Support;

namespace DevHub.AppHost.Tests.Hosting;

public sealed class ResourceConfigsTests
{
    [Fact]
    public void Load_ReadsOneObjectPerResource()
    {
        using var folder = new TempFolder();
        var path = folder.Write("config.json", """{ "host": { "workers": { "Mail": { "Cron": "15" } }, "environment": { "MODE": "demo" } } }""");

        var configs = ResourceConfigs.Load(path);

        Assert.Contains("\"Mail\"", configs.Json("host"));
        Assert.Equal("demo", configs.Environment("host")["MODE"]);
    }

    [Fact]
    public void Load_GivesAnUnconfiguredResourceAnEmptyConfig()
    {
        var configs = ResourceConfigs.Load(null);

        Assert.Equal("{}", configs.Json("anything"));
        Assert.Empty(configs.Environment("anything"));
    }

    [Fact]
    public void Load_RefusesAMissingFile()
    {
        Assert.Throws<FileNotFoundException>(() => ResourceConfigs.Load(Path.Combine(Path.GetTempPath(), "devhub-missing-config.json")));
    }
}
