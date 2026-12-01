using MimeKit;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Notifications;

// Decides whether a new mail is one the apps announce: it comes from the admin address (the report address) and passes the same inbound
// check the New mail flows ask for (TrustedAddresses.CheckInboundAsync: the mailbox's provider verified the sender's domain), since the
// From address alone can be forged. The mail is not moved or changed, and the New mail flows are decided apart from this. No body is kept.
public sealed class AdminMailNotifier(AdminMailNotifications notifications, TrustedAddresses trusted, ILogger<AdminMailNotifier> logger)
{
    public async Task NotifyAsync(string vault, MailboxConnection mailbox, MailRef mail, MimeMessage message, ParsedMail parsed, CancellationToken cancellation)
    {
        if (!trusted.IsReportAddress(parsed.From))
            return;

        var trust = await trusted.CheckInboundAsync(message, mailbox, cancellation);

        if (!trust.Trusted)
        {
            logger.LogInformation("mail {MessageId} in {Mailbox} of {Vault} is from the admin address but gives no notification: {Reason}", mail.MessageId, mailbox.Name, vault, trust.Reason);

            return;
        }

        await notifications.AddAsync(NotificationOf(vault, mailbox, mail, message, parsed), cancellation);
    }

    private static AdminMailNotification NotificationOf(string vault, MailboxConnection mailbox, MailRef mail, MimeMessage message, ParsedMail parsed)
    {
        return new AdminMailNotification
        {
            Vault = vault,
            MailboxId = mailbox.Id,
            MessageId = mail.MessageId,
            InternetMessageId = message.MessageId ?? "",
            Sender = parsed.From,
            Subject = parsed.Subject,
            ReceivedAt = mail.ReceivedAt.UtcDateTime,
            InboxKind = InboxKinds.Of(mailbox),
        };
    }
}
