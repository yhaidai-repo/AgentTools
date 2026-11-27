using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Inbox;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class ReportReplyTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ReviewTestSetup _setup = new(host);

    private ReceiverTestSetup Receiver => _setup.Receiver;

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => Receiver.ResetAsync();

    [Fact]
    public async Task The_reply_goes_from_the_default_send_mailbox_to_the_sender_under_the_report_mails_thread()
    {
        var id = await _setup.ReceiveAsync();

        var approved = await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "  Thanks, recorded.  ");

        var mail = Assert.Single(Receiver.Servers.Sent);
        var row = await Receiver.RowAsync(id);

        Assert.Equal((ReportMails.Sender, $"Re: {row.Subject}", "Thanks, recorded.", row.MessageId), (mail.To, mail.Subject, mail.Text, mail.InReplyTo));
        Assert.Equal("me@mailbox.test", Assert.Single(Receiver.Servers.SentFrom).Account);
        Assert.Equal(new ApprovedReport("OQ-007", true, null), approved);
        Assert.Equal("Thanks, recorded.", row.ReplyText);
        Assert.NotNull(row.RepliedAt);
    }

    [Fact]
    public async Task A_sender_no_longer_trusted_gets_no_reply_and_the_record_is_kept()
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.WithDbAsync(db => db.Configs.Where(row => row.Key == TrustedAddressesSetting.Key).ExecuteDeleteAsync());

        var approved = await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");
        var row = await Receiver.RowAsync(id);

        Assert.Empty(Receiver.Servers.Sent);
        Assert.False(approved.Replied);
        Assert.Equal($"No reply was sent: {ReportMails.Sender} isn't a trusted address: PowerLoom sends its own mail only to trusted addresses.", approved.ReplyError);
        Assert.Equal(("approved", "OQ-007", (DateTime?)null), (row.Status, row.RecordRef, row.RepliedAt));
    }

    [Fact]
    public async Task A_failed_reply_keeps_the_record_and_returns_the_mail_error()
    {
        var id = await _setup.ReceiveAsync();

        Receiver.Servers.SendFailure = "SMTP refused the sign-in.";

        var approved = await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");
        var row = await Receiver.RowAsync(id);

        Assert.Equal(new ApprovedReport("OQ-007", false, "SMTP refused the sign-in."), approved);
        Assert.Equal(("approved", "OQ-007", (DateTime?)null), (row.Status, row.RecordRef, row.RepliedAt));
    }

    [Fact]
    public async Task Without_a_mailbox_that_can_send_no_reply_goes_and_the_record_is_kept()
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.Kit.ChangeMailboxAsync(Receiver.MailboxId, connection => connection.SmtpHost = "");

        var approved = await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");

        Assert.Empty(Receiver.Servers.Sent);
        Assert.StartsWith("No reply was sent: No mailbox can send mail", approved.ReplyError);
        Assert.Equal("OQ-007", approved.RecordRef);
    }

    [Fact]
    public async Task A_mail_that_came_without_a_message_id_is_answered_unthreaded()
    {
        var message = ReportMails.Mail(new MailParts(ReportMails.Json(ReportMails.Document(Guid.CreateVersion7()))));

        message.Headers.Remove("Message-Id");
        Receiver.Mailbox.Add(message, DateTimeOffset.UtcNow);
        await Receiver.Kit.SyncAsync();

        var id = (await Receiver.ReceivedAsync()).Single().Id;

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");

        Assert.StartsWith(ReceivedReportRecords.NoMessageIdPrefix, (await Receiver.RowAsync(id)).MessageId);
        Assert.Null(Assert.Single(Receiver.Servers.Sent).InReplyTo);
    }
}
