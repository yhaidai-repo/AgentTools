using System.Text.Json;
using PowerLoom.DevHubIntegration.Features.DevHub;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using PowerLoom.DevHubIntegration.Settings;

namespace PowerLoom.Api.Tests.DevHub;

// The DevHub installed with PowerLoom as every vault's default. No database: what applies and what a save keeps.
public sealed class DevHubInstallationTests
{
    private const string InstalledUrl = "http://host.docker.internal:47811";
    private const string InstalledToken = "installed-token";

    private static readonly DevHubInstallationOptions Installed = new() { Url = $"{InstalledUrl}/", Token = InstalledToken };

    private static readonly DevHubInstallationOptions NotInstalled = new();

    [Fact]
    public void A_vault_that_saved_nothing_uses_the_installation_and_is_on()
    {
        var applying = Installed.Apply(new DevHubSettings());

        Assert.True(applying.Enabled);
        Assert.True(applying.UsesInstallation);
        Assert.Equal((InstalledUrl, InstalledToken), (applying.Url, applying.Token));
    }

    [Fact]
    public void A_vault_that_switched_off_stays_off()
    {
        Assert.False(Installed.Apply(new DevHubSettings { Enabled = false }).Enabled);
    }

    [Theory]
    [InlineData("http://other:1", "own", "http://other:1", "own")]
    [InlineData("", "own", InstalledUrl, "own")]
    [InlineData(InstalledUrl, "", InstalledUrl, InstalledToken)]
    [InlineData("http://other:1", "", "http://other:1", "")]
    public void The_vault_s_own_values_win_and_the_installation_s_token_stays_at_its_address(string url, string token, string appliedUrl, string appliedToken)
    {
        var applying = Installed.Apply(new DevHubSettings { Url = url, Token = token });

        Assert.Equal((appliedUrl, appliedToken), (applying.Url, applying.Token));
    }

    [Theory]
    [InlineData("", "")]
    [InlineData(InstalledUrl, "")]
    [InlineData("", InstalledToken)]
    public void Without_a_complete_installation_nothing_changes(string url, string token)
    {
        var applying = new DevHubInstallationOptions { Url = url, Token = token }.Apply(new DevHubSettings());

        Assert.False(applying.Enabled);
        Assert.False(applying.UsesInstallation);
        Assert.Equal((DevHubSettings.DefaultUrl, ""), (applying.Url, applying.Token));
    }

    [Fact]
    public void Settings_saved_before_the_switch_could_be_empty_keep_their_meaning()
    {
        var saved = JsonSerializer.Deserialize<DevHubSettings>("""{"enabled":false,"url":"http://other:1","token":"own"}""", JsonSerializerOptions.Web)!;

        var applying = Installed.Apply(saved);

        Assert.Equal((false, "http://other:1", "own"), (applying.Enabled, applying.Url, applying.Token));
    }

    [Fact]
    public void Saving_switched_on_with_the_installation_keeps_the_vault_following_it()
    {
        var changed = Save(new DevHubSettings(), new SaveDevHubRequest(true, "", null, true), Installed);

        Assert.Null(changed.Enabled);
        Assert.Equal(("", "", true), (changed.Url, changed.Token, changed.BuildUnpushedBranches));
        Assert.True(Installed.Apply(changed).Enabled);
        Assert.False(NotInstalled.Apply(changed).Enabled);
    }

    [Fact]
    public void Saving_switched_off_is_kept()
    {
        var changed = Save(new DevHubSettings(), new SaveDevHubRequest(false, null, null), Installed);

        Assert.False(changed.Enabled);
    }

    [Fact]
    public void Saving_an_own_connection_overrides_the_installation_and_the_way_back_forgets_it()
    {
        var own = Save(new DevHubSettings(), new SaveDevHubRequest(true, "http://other:1/", "own"), Installed);
        var back = Save(own, new SaveDevHubRequest(true, "http://other:1", null, UseInstallation: true), Installed);

        Assert.Equal((true, "http://other:1", "own"), (own.Enabled, own.Url, own.Token));
        Assert.Equal(((bool?)null, "", ""), (back.Enabled, back.Url, back.Token));
    }

    [Fact]
    public void Switching_on_another_address_needs_its_own_token()
    {
        var changed = DevHubConnection.Changed(new DevHubSettings(), new SaveDevHubRequest(true, "http://other:1", null), Installed.Apply);

        Assert.False(changed.Ok);
    }

    [Fact]
    public void Without_an_installation_a_save_is_as_before()
    {
        var changed = Save(new DevHubSettings { Token = "own" }, new SaveDevHubRequest(true, null, null), NotInstalled);

        Assert.True(changed.Enabled);
        Assert.Equal((DevHubSettings.DefaultUrl, "own"), (NotInstalled.Apply(changed).Url, changed.Token));
        Assert.False(DevHubConnection.Changed(new DevHubSettings(), new SaveDevHubRequest(true, null, null), NotInstalled.Apply).Ok);
    }

    [Fact]
    public void The_test_uses_the_installation_for_empty_fields_but_not_its_token_for_a_typed_address()
    {
        var installed = DevHubConnection.TargetOf(new DevHubSettings(), new TestDevHubRequest(null, null), Installed.Apply);
        var typed = DevHubConnection.TargetOf(new DevHubSettings(), new TestDevHubRequest("http://typed:1", null), Installed.Apply);

        Assert.Equal(new DevHubTarget(InstalledUrl, InstalledToken), installed.Value);
        Assert.False(typed.Ok);
    }

    private static DevHubSettings Save(DevHubSettings saved, SaveDevHubRequest request, DevHubInstallationOptions installation)
    {
        var changed = DevHubConnection.Changed(saved, request, installation.Apply);

        Assert.True(changed.Ok);

        return changed.Value;
    }
}
