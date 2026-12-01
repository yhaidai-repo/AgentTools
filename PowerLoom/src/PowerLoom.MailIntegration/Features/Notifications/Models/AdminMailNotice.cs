namespace PowerLoom.MailIntegration.Features.Notifications.Models;

// One mail from the admin address as the apps show it. `InboxKind` (InboxKinds) and `InternetMessageId` (the Message-ID header, empty
// when the mail has none) are what the Open inbox link is built from.
public sealed record AdminMailNotice(long Id, string Sender, string Subject, DateTime ReceivedAt, string InboxKind, string InternetMessageId);
