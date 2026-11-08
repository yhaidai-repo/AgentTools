using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.ConfluenceIntegration;
using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Settings;
using PowerLoom.Features.Status.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Confluence;

// Confluence is a per-vault integration (user decision 2026-11-09); the old PowerLoom-wide account (.env and the global
// `operations` record) is only the fallback of a vault that never saved its own.
[Collection(PowerLoomCollection.Name)]
public sealed class ConfluenceSettingsTests(PowerLoomHost host)
{
    private const string StatusKey = "confluence";
    private const string Vault = PowerLoomHost.Vault;

    private static ConfluenceOptions Env(string email = "", string site = "") => new() { Email = email, ApiToken = "synthetic", Site = site };

    private static ConfluenceSettings Own(bool enabled = true, string token = "own-token") => new() { Enabled = enabled, Site = "https://own.example.invalid", Email = "own@example.test", ApiToken = token };

    [Fact]
    public void The_fallback_puts_what_the_old_settings_saved_over_the_env_defaults_and_empty_ones_leave_them()
    {
        var env = Env("env@example.test", "https://env.example.invalid");

        var saved = env.AsFallback(new LegacyConfluenceDefaults("https://saved.example.invalid", "saved@example.test"));
        var empty = env.AsFallback(new LegacyConfluenceDefaults(" ", null));

        Assert.Equal((true, "saved@example.test", "https://saved.example.invalid", "synthetic"), (saved.Enabled, saved.Email, saved.Site, saved.ApiToken));
        Assert.Equal(("env@example.test", "https://env.example.invalid"), (empty.Email, empty.Site));
    }

    [Fact]
    public void The_token_alone_does_not_configure_Confluence_a_site_must_be_https_and_the_switch_decides_if_it_is_active()
    {
        Assert.False(Env().AsFallback(new LegacyConfluenceDefaults()).IsConfigured);
        Assert.False(Env().AsFallback(new LegacyConfluenceDefaults("http://plain.example.invalid", "me@example.test")).IsConfigured);
        Assert.True(Env().AsFallback(new LegacyConfluenceDefaults("https://ok.example.invalid", "me@example.test")).IsActive);
        Assert.False(Own(enabled: false).IsActive);
        Assert.True(Own(enabled: false).IsConfigured);
    }

    [Fact]
    public void A_vault_that_is_off_or_incomplete_says_so_by_name()
    {
        Assert.Contains("is off for test-vault", Own(enabled: false).ProblemOf(Vault));
        Assert.Contains("incomplete", Own(token: "").ProblemOf(Vault));
        Assert.Null(Own().ProblemOf(Vault));
    }

    [Fact]
    public async Task A_vault_without_settings_falls_back_to_the_old_account_and_its_own_settings_replace_it()
    {
        var env = Env("env@example.test", "https://env.example.invalid");

        try
        {
            Assert.Equal(("env@example.test", "synthetic", true), await ReadEffectiveAsync(env));
            Assert.Equal(("own@example.test", "own-token", true), await SaveThenReadAsync(env, Own()));
            Assert.Equal(("own@example.test", "", false), await SaveThenReadAsync(env, Own(token: "")));
        }
        finally
        {
            await DeleteAsync(VaultSettings.KeyOf(Vault, "confluence"));
        }
    }

    [Fact]
    public async Task The_client_factory_reads_the_vault_each_time_so_a_change_needs_no_restart()
    {
        var factory = new ConfluenceClientFactory(host.Host.Services.GetRequiredService<IHttpClientFactory>(), host.Host.Services.GetRequiredService<IServiceScopeFactory>());

        try
        {
            Assert.Null((await factory.CreateAsync(Vault, CancellationToken.None)).Client);

            await SaveVaultAsync(Own());
            Assert.NotNull((await factory.CreateAsync(Vault, CancellationToken.None)).Client);

            await SaveVaultAsync(Own(enabled: false));
            Assert.Contains("is off for test-vault", (await factory.CreateAsync(Vault, CancellationToken.None)).Problem);
        }
        finally
        {
            await DeleteAsync(VaultSettings.KeyOf(Vault, "confluence"));
        }
    }

    [Fact]
    public async Task The_status_counts_a_vault_with_its_own_active_settings_or_the_fallback_of_one_without()
    {
        try
        {
            await SaveRawAsync(StatusKey, new { email = (string?)null, site = (string?)null, tokenSet = true });
            Assert.False(await IsConfiguredAsync());

            await SaveVaultAsync(Own(enabled: false));
            Assert.False(await IsConfiguredAsync());

            await SaveVaultAsync(Own());
            Assert.True(await IsConfiguredAsync());

            await DeleteAsync(VaultSettings.KeyOf(Vault, "confluence"));
            await SaveRawAsync(LegacyConfluenceDefaults.Key, new LegacyConfluenceDefaults("https://saved.example.invalid", "saved@example.test"));
            Assert.True(await IsConfiguredAsync());
        }
        finally
        {
            await DeleteAsync(LegacyConfluenceDefaults.Key);
            await DeleteAsync(StatusKey);
            await DeleteAsync(VaultSettings.KeyOf(Vault, "confluence"));
        }
    }

    private async Task<(string Email, string Token, bool Active)> SaveThenReadAsync(ConfluenceOptions env, ConfluenceSettings settings)
    {
        await SaveVaultAsync(settings);

        return await ReadEffectiveAsync(env);
    }

    private async Task<(string Email, string Token, bool Active)> ReadEffectiveAsync(ConfluenceOptions env)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = new ConfluenceSettingsStore(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), Options.Create(env));
        var effective = await store.ReadEffectiveAsync(Vault, CancellationToken.None);

        return (effective.Email, effective.ApiToken, effective.IsActive);
    }

    private async Task<bool> IsConfiguredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ConfluenceStatusProbe>().IsConfiguredAsync(CancellationToken.None);
    }

    private async Task SaveVaultAsync(ConfluenceSettings settings)
    {
        using var scope = host.Host.Services.CreateScope();

        await VaultConfluence.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), Vault, settings, CancellationToken.None);
    }

    private async Task SaveRawAsync<T>(string key, T value)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), key, value, CancellationToken.None);
    }

    private async Task DeleteAsync(string key)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), key, CancellationToken.None);
    }
}
