using DevHub.AppHost.Tests.Support;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Secrets;
using Microsoft.Extensions.Options;

namespace DevHub.AppHost.Tests.Secrets;

public sealed class DevSecretValuesTests : IDisposable
{
    private const string HubToken = "hub-token-0123456789abcdef";

    private const string ApiKey = "api-key-value-1234";

    private readonly TempFolder _folder = new();

    private readonly DevSecretValues _values;

    public DevSecretValuesTests()
    {
        _folder.Write("values.dev.json", $$"""{ "dev-hub-token": "{{HubToken}}", "api-key": "{{ApiKey}}", "api-url": "https://localhost:6101" }""");
        _values = new DevSecretValues(new DevSecretsFiles(Options.Create(new DevHubOptions { ValuesDir = _folder.Path })));
    }

    [Fact]
    public void An_agent_never_learns_DevHubs_own_token_by_name()
    {
        var names = _values.Names();

        Assert.Equal(["api-key", "api-url"], names);
    }

    [Fact]
    public void DevHubs_own_token_is_never_handed_out_while_other_values_are()
    {
        var token = _values.Resolve("dev-hub-token");
        var key = _values.Resolve("api-key");

        Assert.Null(token);
        Assert.Equal(ApiKey, key);
    }

    [Fact]
    public void DevHubs_own_token_is_still_redacted()
    {
        var redacted = _values.RedactionValues();

        Assert.Contains(HubToken, redacted);
        Assert.Contains(ApiKey, redacted);
    }

    public void Dispose() => _folder.Dispose();
}
