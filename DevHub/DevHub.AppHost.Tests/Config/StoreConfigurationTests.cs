using DevHub.AppHost.Manifest;
using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests.Config;

// The dev-secrets store folder always comes from configuration: no part of DevHub guesses one.
public sealed class StoreConfigurationTests : IDisposable
{
    private readonly TempFolder _store = new();

    [Fact]
    public void DevHub_starts_on_the_configured_store_with_or_without_a_project()
    {
        _store.Write("values.dev.json", "{}");

        var options = Read(_store.Path);

        Assert.Equal(_store.Path, options.ValuesDir);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    public void DevHub_refuses_to_start_without_a_store_and_says_what_to_set(string? valuesDir)
    {
        var refusal = Assert.Throws<OptionsValidationException>(() => Read(valuesDir));

        var failure = Assert.Single(refusal.Failures);

        Assert.Contains("set DEV_SECRETS_VALUES_DIR to your store folder", failure);
    }

    [Fact]
    public void DevHub_refuses_a_configured_folder_without_the_dev_values()
    {
        var refusal = Assert.Throws<OptionsValidationException>(() => Read(_store.Path));

        Assert.Contains("values.dev.json", Assert.Single(refusal.Failures));
    }

    [Theory]
    [InlineData("C:/argument", "C:/devhub", "C:/store", "C:/argument")]
    [InlineData(null, "C:/devhub", "C:/store", "C:/devhub")]
    [InlineData(null, null, "C:/store", "C:/store")]
    [InlineData(null, "", "C:/store", "C:/store")]
    public void The_AppHost_takes_the_configured_folder(string? argument, string? devHubVariable, string? storeVariable, string expected)
    {
        var folder = ManifestLocation.ValuesFolder(Arguments(argument), Variables(devHubVariable, storeVariable));

        Assert.Equal(expected, folder);
    }

    [Fact]
    public void The_AppHost_refuses_to_start_without_a_store_and_says_what_to_set()
    {
        var refusal = Assert.Throws<InvalidOperationException>(() => ManifestLocation.ValuesFolder(Arguments(null), Variables(null, null)));

        Assert.Contains("set DEV_SECRETS_VALUES_DIR to your store folder", refusal.Message);
    }

    // The options as the host reads them: from configuration, checked as at start.
    private static DevHubOptions Read(string? valuesDir)
    {
        var settings = new Dictionary<string, string?>
        {
            ["DevHub:Token"] = new string('k', 40),
            ["DevHub:ScriptsDir"] = ToolFolder.Path,
            ["DevHub:ValuesDir"] = valuesDir
        };
        var services = new ServiceCollection();

        services.AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        services.AddCheckedDevHubOptions();

        using var provider = services.BuildServiceProvider();

        return provider.GetRequiredService<IOptions<DevHubOptions>>().Value;
    }

    private static IConfiguration Arguments(string? valuesDir) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["values-dir"] = valuesDir }).Build();

    private static Func<string, string?> Variables(string? devHubVariable, string? storeVariable) =>
        name => name == "DEVHUB_VALUES_DIR" ? devHubVariable : name == "DEV_SECRETS_VALUES_DIR" ? storeVariable : null;

    public void Dispose() => _store.Dispose();
}
