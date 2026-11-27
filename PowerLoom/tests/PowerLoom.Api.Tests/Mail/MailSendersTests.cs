using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Features.Senders.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The default send mailbox: only an IMAP mailbox with an SMTP host is a sender (see MailSmtpSettingsTests), so Gmail and IMAP mailboxes without one give
// no default to choose.
[Collection(PowerLoomCollection.Name)]
public sealed class MailSendersTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string SendersPath = "/api/mail/senders";
    private const string DefaultPath = "/api/mail/default";

    private readonly MailTestKit _kit = new(host);

    public Task InitializeAsync() => ResetAsync();

    public async Task DisposeAsync()
    {
        await _kit.CleanAsync();
        await ResetAsync();
    }

    [Fact]
    public async Task Connected_mailboxes_that_cannot_send_are_no_senders_and_nothing_needs_a_choice()
    {
        await _kit.ConnectAsync(MailboxKinds.Gmail);
        await _kit.ConnectAsync(MailboxKinds.Imap);

        var summary = await host.Host.GetAsJson<MailSendersSummary>(SendersPath);

        Assert.Empty(summary!.Senders);
        Assert.Null(summary.Default);
        Assert.False(summary.NeedsChoice);
    }

    [Fact]
    public async Task Choosing_a_mailbox_that_cannot_send_is_refused_and_nothing_is_saved()
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SetMailDefaultRequest(PowerLoomHost.Vault, connection.Id)).ToUrl(DefaultPath);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Contains($"Mailbox {connection.Id} of {PowerLoomHost.Vault} can't send mail", await refused.ReadAsTextAsync());
        Assert.Null(await ReadDefaultAsync());
    }

    [Fact]
    public async Task A_saved_default_whose_mailbox_cannot_send_is_not_the_default()
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await SaveDefaultAsync(new MailDefaultSetting { Vault = PowerLoomHost.Vault, MailboxId = connection.Id });

        var summary = await host.Host.GetAsJson<MailSendersSummary>(SendersPath);

        Assert.Null(summary!.Default);
    }

    [Fact]
    public async Task Every_live_vaults_mail_settings_are_listed_in_one_read()
    {
        var (connection, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        using var scope = host.Host.Services.CreateScope();
        var all = await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().OfAllVaultsAsync(CancellationToken.None);

        var vault = Assert.Single(all, entry => entry.Vault == PowerLoomHost.Vault);

        Assert.Contains(vault.Settings.Mailboxes, mailbox => mailbox.Id == connection.Id);
    }

    private async Task<MailDefaultSetting?> ReadDefaultAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await GlobalSettings.ReadAsync<MailDefaultSetting>(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), MailDefaultSetting.Key, CancellationToken.None);
    }

    private async Task SaveDefaultAsync(MailDefaultSetting setting)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), MailDefaultSetting.Key, setting, CancellationToken.None);
    }

    private async Task ResetAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), MailDefaultSetting.Key, CancellationToken.None);
    }
}
