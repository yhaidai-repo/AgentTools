using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.ConfluenceIntegration;
using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.Features.Status.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Confluence;

// The Confluence site and account are Settings now (the global `operations` record); the .env values are only their defaults.
[Collection(PowerLoomCollection.Name)]
public sealed class ConfluenceSettingsTests(PowerLoomHost host)
{
    private const string StatusKey = "confluence";

    private static ConfluenceOptions Env(string email = "", string site = "") => new() { Email = email, ApiToken = "synthetic", Site = site };

    [Fact]
    public void Saved_values_win_over_the_env_defaults_and_empty_ones_leave_them()
    {
        var env = Env("env@example.test", "https://env.example.invalid");

        var saved = env.With(new OperationsSettings("https://saved.example.invalid", "saved@example.test"));
        var empty = env.With(new OperationsSettings(" ", null));

        Assert.Equal(("saved@example.test", "https://saved.example.invalid", "synthetic"), (saved.Email, saved.Site, saved.ApiToken));
        Assert.Equal(("env@example.test", "https://env.example.invalid"), (empty.Email, empty.Site));
    }

    [Fact]
    public void The_token_alone_does_not_configure_Confluence_and_a_site_must_be_https()
    {
        Assert.False(Env().With(new OperationsSettings()).IsConfigured);
        Assert.False(Env().With(new OperationsSettings("http://plain.example.invalid", "me@example.test")).IsConfigured);
        Assert.True(Env().With(new OperationsSettings("https://ok.example.invalid", "me@example.test")).IsConfigured);
    }

    [Fact]
    public async Task The_client_factory_reads_the_saved_account_each_time_so_a_change_needs_no_restart()
    {
        var factory = new ConfluenceClientFactory(host.Host.Services.GetRequiredService<IHttpClientFactory>(), Options.Create(Env()), host.Host.Services.GetRequiredService<IServiceScopeFactory>());

        try
        {
            Assert.Null(await factory.CreateAsync(CancellationToken.None));

            await SaveAsync(new OperationsSettings("https://saved.example.invalid", "saved@example.test"));
            Assert.NotNull(await factory.CreateAsync(CancellationToken.None));

            await SaveAsync(new OperationsSettings());
            Assert.Null(await factory.CreateAsync(CancellationToken.None));
        }
        finally
        {
            await DeleteAsync(OperationsSettings.Key);
        }
    }

    [Fact]
    public async Task The_status_puts_the_saved_site_and_account_over_what_the_API_reported_at_start()
    {
        try
        {
            await SaveRawAsync(StatusKey, new { email = (string?)null, site = (string?)null, tokenSet = true });
            Assert.False(await IsConfiguredAsync());

            await SaveAsync(new OperationsSettings("https://saved.example.invalid", "saved@example.test"));
            Assert.True(await IsConfiguredAsync());

            await SaveRawAsync(StatusKey, new { email = "old@example.test", site = "https://old.example.invalid", tokenSet = false });
            Assert.False(await IsConfiguredAsync());
        }
        finally
        {
            await DeleteAsync(OperationsSettings.Key);
            await DeleteAsync(StatusKey);
        }
    }

    private async Task<bool> IsConfiguredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ConfluenceStatusProbe>().IsConfiguredAsync(CancellationToken.None);
    }

    private Task SaveAsync(OperationsSettings settings) => SaveRawAsync(OperationsSettings.Key, settings);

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
