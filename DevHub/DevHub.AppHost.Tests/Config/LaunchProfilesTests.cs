using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;

namespace DevHub.AppHost.Tests.Config;

public sealed class LaunchProfilesTests : IDisposable
{
    private readonly TempFolder _store = new();
    private readonly TempFolder _repo = new();

    [Fact]
    public void The_profiles_come_from_the_project_launch_settings_in_its_repo()
    {
        _repo.Write("Api/Properties/launchSettings.json", """
            {
              // a comment, as Visual Studio allows
              "profiles": { "Development": {}, "https": {}, },
            }
            """);

        var profiles = ProfilesOf("shop/Api/Api.csproj");

        Assert.Equal(["Development", "https"], profiles);
    }

    [Fact]
    public void A_project_path_that_leaves_its_repo_reads_nothing()
    {
        _store.Write("Properties/launchSettings.json", """{ "profiles": { "Leak": {} } }""");

        var outside = $"shop/../{Path.GetFileName(_store.Path)}/Api.csproj";

        Assert.Empty(ProfilesOf(outside));
    }

    [Theory]
    [InlineData("unknown/Api/Api.csproj")]
    [InlineData("shop/Missing/Missing.csproj")]
    [InlineData("shop")]
    public void An_unknown_project_or_one_without_settings_has_none(string project)
    {
        Assert.Empty(ProfilesOf(project));
    }

    private string[] ProfilesOf(string project)
    {
        var repoFolder = _repo.Path.Replace(Path.DirectorySeparatorChar, '/');

        _store.Write("manifest.json", """{ "resources": {} }""");
        _store.Write("map.json", $$"""{ "repos": { "shop": "{{repoFolder}}" }, "projects": {} }""");

        var files = new DevSecretsFiles(Microsoft.Extensions.Options.Options.Create(new DevHubOptions { ProjectDir = _store.Path, ValuesDir = _store.Path }));

        return new LaunchProfiles(files).Of(project);
    }

    public void Dispose()
    {
        _store.Dispose();
        _repo.Dispose();
    }
}
