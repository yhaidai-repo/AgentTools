using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;

namespace DevHub.AppHost.Tests.Config;

public sealed class ConfigCatalogTests
{
    [Fact]
    public void ValueUsage_NamesTheHooksThatReadAValueThemselves()
    {
        using var folder = new TempFolder();

        folder.Write("manifest.json", """
            {
              "hooks": {
                "shovel": { "command": "pwsh", "reads": ["bus-connection"] },
                "install": { "command": "pwsh", "reads": [] }
              },
              "resources": {}
            }
            """);

        var usage = CatalogOf(folder.Path).ValueUsage();

        Assert.Equal(["the manifest's hook shovel"], usage["bus-connection"]);
        Assert.Single(usage["dev-hub-token"]);
        Assert.Equal(2, usage.Count);
    }

    [Fact]
    public void ValueUsage_AcceptsAManifestWithoutHooks()
    {
        using var folder = new TempFolder();

        folder.Write("manifest.json", """{ "resources": {} }""");

        var usage = CatalogOf(folder.Path).ValueUsage();

        Assert.Equal(["dev-hub-token"], usage.Keys);
    }

    [Fact]
    public void ValueUsage_SkipsNullEntries()
    {
        using var folder = new TempFolder();

        folder.Write("manifest.json", """
            { "hooks": { "gone": null, "shovel": { "reads": [null, "bus-connection"] } }, "resources": {} }
            """);

        var usage = CatalogOf(folder.Path).ValueUsage();

        Assert.Equal(["bus-connection", "dev-hub-token"], usage.Keys.Order());
    }

    [Theory]
    [InlineData("""{ "hooks": { "shovel": { "command": "pwsh" } }, "resources": {} }""")]
    [InlineData("""{ "hooks": { "shovel": null }, "resources": {} }""")]
    [InlineData("""{ "hooks": { "shovel": { "reads": null } }, "resources": {} }""")]
    public void LayoutRefusal_RefusesAHookWithoutReads(string manifest)
    {
        using var folder = new TempFolder();

        folder.Write("manifest.json", manifest);

        var refusal = FilesOf(folder.Path).LayoutRefusal();

        Assert.Contains("old DevHub layout", refusal);
        Assert.Contains("shovel", refusal);
        Assert.Contains("manifest.stage4.json", refusal);
    }

    [Theory]
    [InlineData("""{ "hooks": { "install": { "reads": [] } }, "resources": {} }""")]
    [InlineData("""{ "resources": {} }""")]
    public void LayoutRefusal_AcceptsEveryHookWithReadsAndNoHooks(string manifest)
    {
        using var folder = new TempFolder();

        folder.Write("manifest.json", manifest);

        Assert.Null(FilesOf(folder.Path).LayoutRefusal());
    }

    private static ConfigCatalog CatalogOf(string projectDir) => new(FilesOf(projectDir));

    private static DevSecretsFiles FilesOf(string projectDir) =>
        new(Microsoft.Extensions.Options.Options.Create(new DevHubOptions { ProjectDir = projectDir, ValuesDir = projectDir }));
}
