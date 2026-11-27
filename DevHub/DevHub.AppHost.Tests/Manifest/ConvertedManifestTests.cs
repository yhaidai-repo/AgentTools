using System.Diagnostics;
using DevHub.AppHost.Manifest;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Tests.Manifest;

// The shape the one-off converter writes (hooks before the build, once-per-repo patches, containers with a TCP and a URL
// check, calls that become targets), with neutral names. A fixture, never the live project folder.
public sealed class ConvertedManifestTests
{
    private static string FixtureManifest => Path.Combine(AppContext.BaseDirectory, "Fixtures", "converted", "manifest.json");

    [Fact]
    public void Load_AcceptsTheConvertedShape()
    {
        var loaded = ManifestLoader.Load(FixtureManifest);

        var catalog = loaded.Manifest.Resources["catalog"];

        Assert.Equal("dev", loaded.Environment);
        Assert.Equal("C:/example/shop", loaded.Manifest.Repos["shop"]);
        Assert.Equal(["use-local-patches", "source-identity"], catalog.Hooks.BeforeBuild.Select(hook => hook.Name));
        Assert.Equal("catalog/src/Catalog.Indexer/scripts", catalog.Hooks.BeforeStart[1].Path);
        Assert.True(loaded.Manifest.Hooks["use-local-patches"].OncePerRepo);
    }

    [Fact]
    public void Load_TurnsCallsIntoTargetsThatFollowWhatRuns()
    {
        var resources = ManifestLoader.Load(FixtureManifest).Manifest.Resources;

        Assert.All(resources.Values.SelectMany(resource => resource.Targets.Values), target => Assert.Equal(TargetManifest.AutoDefault, target.Default));
        Assert.Equal(["cache"], resources["orders"].Targets.Keys);
        Assert.Equal(["broker", "orders"], resources["worker"].Targets.Keys.Order());
        Assert.Equal(["catalog", "orders"], resources["web"].Targets.Keys.Order());
        Assert.Equal("@values:local:catalog-key", resources["catalog"].Env["parameters__api-key"]);
    }

    [Fact]
    public void Describe_ListsEveryResourceAndMarksTheOneThatIsOnlyConfigured()
    {
        var summary = ManifestSummary.Describe(ManifestLoader.Load(FixtureManifest));

        Assert.StartsWith("OK demo (dev): 7 resources", summary);
        Assert.Contains("catalog [dotnet] :7456 switch orders", summary);
        Assert.Contains("worker [dotnet] after broker,cache switch broker,orders", summary);
        Assert.Contains("reports [dotnet] (configuration only)", summary);
        Assert.DoesNotContain("s3cret", summary);
    }

    [Theory]
    [InlineData("--validate")]
    [InlineData("--validate=true")]
    public async Task Validate_PrintsTheSummaryAndStopsWithoutStartingAnything(string flag)
    {
        var apphost = Path.Combine(AppContext.BaseDirectory, "DevHub.AppHost.exe");

        using var process = Process.Start(new ProcessStartInfo(apphost, ["--manifest", FixtureManifest, flag, "--values-env", "stage"])
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        })!;

        var output = await process.StandardOutput.ReadToEndAsync();

        await process.WaitForExitAsync();

        Assert.Equal(0, process.ExitCode);
        Assert.StartsWith("OK demo (stage): 7 resources", output);
    }

    [Fact]
    public void WithValidateValue_GivesABareFlagAValue()
    {
        Assert.Equal(["--manifest", "x", "--validate=true", "--other"], ManifestLocation.WithValidateValue(["--manifest", "x", "--validate", "--other"]));
    }
}
