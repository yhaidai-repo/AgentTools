using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Features.Senders.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Mail;

// An IMAP mailbox sends over SMTP once it has an SMTP host: saved through the mailbox endpoint, shown without the password, and then
// listed as a sender.
[Collection(PowerLoomCollection.Name)]
public sealed class MailSmtpSettingsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string MailboxesPath = $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes";
    private const string SendersPath = "/api/mail/senders";

    private readonly MailTestKit _kit = new(host);

    public Task InitializeAsync() => ResetAsync();

    public async Task DisposeAsync()
    {
        await _kit.CleanAsync();
        await ResetAsync();
    }

    [Fact]
    public async Task A_mailbox_with_an_smtp_host_can_send_and_is_the_default_sender()
    {
        var saved = await SaveAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com" });
        var senders = await host.Host.GetAsJson<MailSendersSummary>(SendersPath);

        Assert.Equal(("smtp.example.com", 465, SmtpSecurities.Tls, true), (saved.SmtpHost, saved.SmtpPort, saved.SmtpSecurity, saved.CanSend));
        Assert.Equal(saved.Id, Assert.Single(senders!.Senders).MailboxId);
        Assert.Equal(saved.Id, senders.Default!.MailboxId);
        Assert.False(senders.NeedsChoice);
    }

    [Fact]
    public async Task The_smtp_port_and_security_are_saved_and_kept_when_a_later_save_leaves_them_out()
    {
        var saved = await SaveAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com", SmtpPort = 587, SmtpSecurity = SmtpSecurities.StartTls });
        var again = await SaveAsync(Request(saved.Id, null) with { Folder = "INBOX.Orders" });

        Assert.Equal(("smtp.example.com", 587, SmtpSecurities.StartTls), (again.SmtpHost, again.SmtpPort, again.SmtpSecurity));
    }

    [Fact]
    public async Task An_empty_smtp_host_turns_sending_off()
    {
        var saved = await SaveAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com" });
        var off = await SaveAsync(Request(saved.Id, null) with { SmtpHost = "" });
        var senders = await host.Host.GetAsJson<MailSendersSummary>(SendersPath);

        Assert.False(off.CanSend);
        Assert.Empty(senders!.Senders);
    }

    [Fact]
    public async Task A_mailbox_without_an_smtp_host_cannot_send()
    {
        var saved = await SaveAsync(Request(null, "app-password"));

        Assert.False(saved.CanSend);
        Assert.Equal(string.Empty, saved.SmtpHost);
    }

    [Fact]
    public async Task A_port_or_security_that_is_not_valid_is_refused()
    {
        var badPort = await RefusedAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com", SmtpPort = 70000 });
        var badSecurity = await RefusedAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com", SmtpSecurity = "none" });

        Assert.Contains("SMTP port", badPort);
        Assert.Contains("isn't one of: tls, starttls", badSecurity);
    }

    [Fact]
    public async Task A_new_smtp_host_needs_the_app_password_again_because_it_receives_it()
    {
        var saved = await SaveAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com" });

        var refused = await RefusedAsync(Request(saved.Id, null) with { SmtpHost = "smtp.elsewhere.example" });
        var accepted = await SaveAsync(Request(saved.Id, "app-password") with { SmtpHost = "smtp.elsewhere.example" });

        Assert.Contains("enter the app password again", refused);
        Assert.Equal("smtp.elsewhere.example", accepted.SmtpHost);
    }

    [Fact]
    public async Task Several_sending_mailboxes_need_a_choice_before_one_is_the_default()
    {
        var first = await SaveAsync(Request(null, "app-password") with { SmtpHost = "smtp.example.com" });
        var second = await SaveAsync(Request(null, "app-password") with { Name = "Second imap", SmtpHost = "smtp.example.com" });

        var undecided = await host.Host.GetAsJson<MailSendersSummary>(SendersPath);
        var chosen = await host.Host.PutJson(new SetMailDefaultRequest(PowerLoomHost.Vault, second.Id), "/api/mail/default").Receive<MailSendersSummary>();

        Assert.Equal((null, true, 2), (undecided!.Default, undecided.NeedsChoice, undecided.Senders.Count));
        Assert.Equal((second.Id, false), (chosen!.Default!.MailboxId, chosen.NeedsChoice));
        Assert.NotEqual(first.Id, chosen.Default.MailboxId);
    }

    private async Task<MailboxSummary> SaveAsync(SaveMailboxRequest request)
    {
        var saved = await host.Host.PutJson(request, MailboxesPath).Receive<MailboxSummary>();

        return saved!;
    }

    private async Task<string> RefusedAsync(SaveMailboxRequest request)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl(MailboxesPath);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        return await result.ReadAsTextAsync();
    }

    private static SaveMailboxRequest Request(string? id, string? password)
    {
        return new SaveMailboxRequest(id, "Sending imap", MailboxKinds.Imap, true, null, "imap.example.com", 993, true, "me@example.com", password);
    }

    private async Task ResetAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), MailDefaultSetting.Key, CancellationToken.None);
    }
}
