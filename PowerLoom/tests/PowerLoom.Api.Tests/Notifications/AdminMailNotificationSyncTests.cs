using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using MimeKit;
using PowerLoom.Api.Tests.Mail;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Notifications;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Notifications;

// A new mail from the admin address (the report address) that the mailbox's provider verified is stored as a notification, in
// addition to whatever the New mail flows do with it; a mail from anyone else, or one the provider did not verify, stores none.
[Collection(PowerLoomCollection.Name)]
public sealed class AdminMailNotificationSyncTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Admin = "admin@author.example";

    private readonly MailTestKit _kit = new(host);

    public async Task InitializeAsync()
    {
        await _kit.SeedAgentAsync();
        UseAdminAddress(Admin);
    }

    public async Task DisposeAsync()
    {
        UseAdminAddress("");
        await DeleteNotificationsAsync();
        await _kit.CleanAsync();
    }

    [Fact]
    public async Task A_verified_mail_from_the_admin_address_is_stored_with_what_the_open_inbox_link_needs_and_no_body()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();

        var received = DateTimeOffset.UtcNow.AddMinutes(-3);
        var mail = mailbox.Add("Your report was answered", Admin, "secret body text", received);

        await _kit.SyncAsync();

        var stored = Assert.Single(await NotificationsAsync());
        var internetId = MimeMessage.Load(new MemoryStream(mailbox.EmlOf(mail))).MessageId;

        Assert.Equal((PowerLoomHost.Vault, connection.Id, mail.MessageId), (stored.Vault, stored.MailboxId, stored.MessageId));
        Assert.Equal((Admin, "Your report was answered", InboxKinds.Gmail, false), (stored.Sender, stored.Subject, stored.InboxKind, stored.Seen));
        Assert.Equal(received.UtcDateTime, stored.ReceivedAt, TimeSpan.FromSeconds(1));
        Assert.False(string.IsNullOrEmpty(internetId));
        Assert.Equal(internetId, stored.InternetMessageId);
        Assert.DoesNotContain("secret body text", stored.Subject + stored.Sender + stored.InternetMessageId);
    }

    [Fact]
    public async Task A_mail_from_another_address_stores_no_notification_even_when_that_address_is_trusted_and_verified()
    {
        var (_, mailbox) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.TrustAsync("friend@vendor.test");
        await _kit.SyncAsync();
        mailbox.Add("Hello", "friend@vendor.test", "x", DateTimeOffset.UtcNow);
        mailbox.Add("Look-alike", "admin@author.example.evil.test", "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        Assert.Empty(await NotificationsAsync());
    }

    [Fact]
    public async Task A_mail_from_the_admin_address_the_provider_did_not_verify_stores_no_notification()
    {
        var (_, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();
        mailbox.AuthenticationResults = "mx.google.com; dkim=fail header.d=author.example; spf=fail; dmarc=fail header.from=author.example";
        mailbox.Add("Forged", Admin, "x", DateTimeOffset.UtcNow);
        mailbox.AuthenticationResults = null;
        mailbox.ProviderAuthservId = null;
        mailbox.Add("No verdict at all", Admin, "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        Assert.Empty(await NotificationsAsync());
    }

    [Fact]
    public async Task No_admin_address_set_means_no_notification()
    {
        var (_, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        UseAdminAddress("");
        await _kit.SyncAsync();
        mailbox.Add("Hello", Admin, "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        Assert.Empty(await NotificationsAsync());
    }

    [Fact]
    public async Task The_notification_is_in_addition_to_the_new_mail_flows_and_changes_nothing_about_the_mail()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Microsoft365);
        var flow = await _kit.SaveFlowAsync("Admin mail", new MailTriggerFilter(Admin, null));

        await _kit.SyncAsync();
        mailbox.Add("Your report was answered", Admin, "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();

        var row = Assert.Single(await _kit.MessagesAsync(connection.Id));

        Assert.Single(await NotificationsAsync());
        Assert.Single(await _kit.ExecutionsAsync(flow));
        Assert.Equal((MailStatuses.Handled, true), (row.Status, row.Eml is not null));
    }

    [Fact]
    public async Task A_mail_handled_again_stores_no_second_notification()
    {
        var (connection, mailbox) = await _kit.ConnectAsync(MailboxKinds.Gmail);

        await _kit.SyncAsync();
        mailbox.Add("Once", Admin, "x", DateTimeOffset.UtcNow);
        await _kit.SyncAsync();
        await ForgetMailAsync(connection.Id);
        await _kit.SetCursorAsync(connection.Id, "0");
        await _kit.SyncAsync();

        Assert.Equal(2, mailbox.Fetches);
        Assert.Single(await NotificationsAsync());
    }

    [Theory]
    [InlineData(MailboxKinds.Gmail, "", InboxKinds.Gmail)]
    [InlineData(MailboxKinds.Microsoft365, "", InboxKinds.Microsoft365)]
    [InlineData(MailboxKinds.Imap, "imap.gmail.com", InboxKinds.Gmail)]
    [InlineData(MailboxKinds.Imap, "IMAP.Gmail.com", InboxKinds.Gmail)]
    [InlineData(MailboxKinds.Imap, "imap.example.com", InboxKinds.Other)]
    public void A_mailbox_opens_in_the_web_mail_of_its_provider_and_another_imap_server_has_none(string kind, string imapHost, string expected)
    {
        Assert.Equal(expected, InboxKinds.Of(new MailboxConnection { Kind = kind, ImapHost = imapHost }));
    }

    private void UseAdminAddress(string address) => host.Host.Services.GetRequiredService<IOptions<ReportAddressOptions>>().Value.Address = address;

    private async Task<List<AdminMailNotification>> NotificationsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AdminMailNotifications.AsNoTracking().Where(row => row.Vault == PowerLoomHost.Vault).OrderBy(row => row.Id).ToListAsync();
    }

    private async Task DeleteNotificationsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AdminMailNotifications.ExecuteDeleteAsync();
    }

    private async Task ForgetMailAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().MailMessages.Where(row => row.MailboxId == mailboxId).ExecuteDeleteAsync();
    }
}
