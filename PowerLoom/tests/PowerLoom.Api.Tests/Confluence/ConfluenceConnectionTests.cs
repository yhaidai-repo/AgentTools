using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Features.Connection.Models;
using PowerLoom.ConfluenceIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Confluence;

[Collection(PowerLoomCollection.Name)]
public sealed class ConfluenceConnectionTests(PowerLoomHost host)
{
    private const string Connection = $"/api/vaults/{PowerLoomHost.Vault}/confluence/connection";
    private const string Site = "https://org.example.invalid";

    [Fact]
    public async Task Saving_keeps_the_token_when_the_field_is_empty_never_returns_it_and_the_test_uses_it()
    {
        var factory = host.Host.Services.GetRequiredService<FakeConfluenceClientFactory>();

        try
        {
            var first = await host.Host.Scenario(scenario =>
            {
                scenario.Put.Json(new SaveConfluenceRequest(true, Site, "sam@x.io", "secret-token-1")).ToUrl(Connection);
                scenario.StatusCodeShouldBeOk();
            });
            await host.Host.PutJson(new SaveConfluenceRequest(false, Site, "sam@x.io", ""), Connection).Receive<SavedConfluence>();

            var saved = await ReadAsync();
            var check = await host.Host.PostJson(new TestConfluenceRequest(Site, "sam@x.io", null), $"{Connection}/test").Receive<ConfluenceCheck>();

            Assert.DoesNotContain("secret-token-1", await first.ReadAsTextAsync());
            Assert.Equal(("secret-token-1", false), (saved!.ApiToken, saved.Enabled));
            Assert.True(check!.Ok);
            Assert.Equal("Connected to org.example.invalid as sam@x.io.", check.Message);
            Assert.Equal("secret-token-1", factory.LastChecked!.ApiToken);
        }
        finally
        {
            await DeleteAsync();
        }
    }

    [Fact]
    public async Task The_saved_token_is_never_sent_to_another_site_and_is_reused_for_the_same_one_written_differently()
    {
        var factory = host.Host.Services.GetRequiredService<FakeConfluenceClientFactory>();

        try
        {
            await host.Host.PutJson(new SaveConfluenceRequest(false, Site, "sam@x.io", "token-bound-to-site"), Connection).Receive<SavedConfluence>();

            var other = await host.Host.PostJson(new TestConfluenceRequest("https://other.example.invalid", "sam@x.io", null), $"{Connection}/test").Receive<ConfluenceCheck>();

            Assert.False(other!.Ok);
            Assert.NotEqual("token-bound-to-site", factory.LastChecked?.ApiToken);

            var same = await host.Host.PostJson(new TestConfluenceRequest(" HTTPS://ORG.example.invalid/ ", "sam@x.io", null), $"{Connection}/test").Receive<ConfluenceCheck>();

            Assert.True(same!.Ok);
            Assert.Equal("token-bound-to-site", factory.LastChecked!.ApiToken);
        }
        finally
        {
            await DeleteAsync();
        }
    }

    [Fact]
    public async Task A_failed_test_is_an_answer_with_the_reason_and_the_form_values_are_not_saved()
    {
        var factory = host.Host.Services.GetRequiredService<FakeConfluenceClientFactory>();
        factory.Client.CheckFailure = new ConfluenceRequestException(401, "Confluence rejected the credentials");

        try
        {
            var rejected = await host.Host.PostJson(new TestConfluenceRequest(Site, "sam@x.io", "typed-token"), $"{Connection}/test").Receive<ConfluenceCheck>();
            var incomplete = await host.Host.PostJson(new TestConfluenceRequest("http://plain.example.invalid", "sam@x.io", "typed-token"), $"{Connection}/test").Receive<ConfluenceCheck>();

            Assert.Equal(new ConfluenceCheck(false, "Confluence rejected the credentials"), rejected);
            Assert.False(incomplete!.Ok);
            Assert.Null(await ReadAsync());
        }
        finally
        {
            factory.Client.CheckFailure = null;
        }
    }

    [Fact]
    public async Task Enabling_an_incomplete_integration_and_saving_in_a_missing_vault_are_refused_while_an_off_one_may_be_incomplete()
    {
        try
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Put.Json(new SaveConfluenceRequest(true, Site, "sam@x.io", "")).ToUrl(Connection);
                scenario.StatusCodeShouldBe(400);
            });
            await host.Host.Scenario(scenario =>
            {
                scenario.Put.Json(new SaveConfluenceRequest(true, Site, "sam@x.io", "token")).ToUrl("/api/vaults/no-such-vault/confluence/connection");
                scenario.StatusCodeShouldBe(404);
            });
            await host.Host.PutJson(new SaveConfluenceRequest(false, "", "", ""), Connection).Receive<SavedConfluence>();

            Assert.False((await ReadAsync())!.Enabled);
        }
        finally
        {
            await DeleteAsync();
        }
    }

    private async Task<ConfluenceSettings?> ReadAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await VaultConfluence.ReadAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task DeleteAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), VaultSettings.KeyOf(PowerLoomHost.Vault, "confluence"), CancellationToken.None);
    }
}
